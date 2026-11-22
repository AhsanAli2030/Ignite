/**
 * 3D models for WebGL sites (a brief whose experience is `webgl`), from five places, all made the same way into one
 * small GLB the site serves itself (meshopt geometry, WebP textures, materials and parts kept apart so they can be
 * recoloured and pulled apart), then looked at in the model studio (model-studio.ts): what it is made of, and renders
 * of it from the fixed views.
 *
 *   upload:<key>         the person's own model (.glb), uploaded on the interview (site-specs/<slug>/own-models/)
 *   khronos:<Name>       a curated Khronos sample model (khronos-models.ts): a sneaker, sofas, chairs, lamps …
 *   polyhaven:<id>       Poly Haven's CC0 models: furniture, props, food, plants, tools, lighting
 *   sketchfab:<uid>      CC0 / CC BY models on Sketchfab, with the operator's own token (remote-models.ts)
 *   ai:meshy:<task>      a model Meshy made from one of the person's photos (remote-models.ts)
 *
 *   searchModels(query, slug)        → candidates the Plan agent looks at, each with a picture
 *   prepareModel(slug, key, found)   → site-specs/<slug>/models/<key>/{model.glb, poster.png, views/*} + models.json
 *
 *   bun studio/builder/src/site/model-source.ts --search "armchair" [--slug s]
 *   bun studio/builder/src/site/model-source.ts --prepare khronos:MaterialsVariantsShoe [slug]
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { siteModelSchema, type SiteModel } from 'studio-shared';
import { z } from 'zod';
import { ROOT, specDir, writeAtomic } from './common.ts';
import { KHRONOS_MODELS, khronosByName, khronosLink, khronosSource, khronosThumb, searchKhronos } from './khronos-models.ts';
import { openModel, renderCut, renderInto, renderTurn } from './model-studio.ts';
import { MESHY_CREDIT, meshySource, searchSketchfab, sketchfabCredit, sketchfabOn, sketchfabSource, type SketchfabModel } from './remote-models.ts';

const run = promisify(execFile);
const API = 'https://api.polyhaven.com';
const UA = 'CodeCraftStudio-SiteBuilder/1.0 (+website generator)';
const DAY = 24 * 3600_000;
/** A model heavier than this is made again with smaller textures. */
const MODEL_BUDGET = 2.5 * 1024 * 1024;
/** Past this many triangles a model is simplified (phones draw it too). */
const TRIANGLE_BUDGET = 150_000;
const GLTF_TRANSFORM = '@gltf-transform/cli@4.5.1';
export const POLY_HAVEN_CREDIT = '3D models from Poly Haven (CC0)';

const cacheDir = () => path.join(ROOT, 'studio-data', 'model-cache');
export const modelsDir = (slug: string) => path.join(specDir(slug), 'models');
const modelsFile = (slug: string) => path.join(specDir(slug), 'models.json');

/** A model the Plan agent can look at and choose. `thumb` is a URL, or a file Studio rendered. */
export type ModelCandidate = {
  id: string; name: string; tags: string[]; categories: string[]; polycount: number; thumb: string; render: string;
  licence: string; credit: string; link: string; source: 'upload' | 'khronos' | 'polyhaven' | 'sketchfab' | 'ai';
  /** Something the agent should know: "your own", "3 colourways". */
  note?: string;
};

/* ---------- the person's own models ---------- */

/** What the API writes when the person uploads a model: site-specs/<slug>/own-models.json and own-models/<file>. */
export const ownModelSchema = z.object({ key: z.string().regex(/^own[0-9]+$/), label: z.string().default(''), file: z.string(), bytes: z.number().default(0) });
export type OwnModel = z.infer<typeof ownModelSchema>;
export const ownModelsDir = (slug: string) => path.join(specDir(slug), 'own-models');

export function readOwnModels(slug: string): OwnModel[] {
  try {
    return z.array(ownModelSchema).parse(JSON.parse(readFileSync(path.join(specDir(slug), 'own-models.json'), 'utf8')));
  } catch {
    return [];
  }
}

/** An uploaded model's picture: rendered once from its three-quarter view. */
async function ownThumb(slug: string, m: OwnModel): Promise<string> {
  const src = path.join(ownModelsDir(slug), path.basename(m.file));
  const hash = createHash('md5').update(readFileSync(src)).digest('hex').slice(0, 12);
  const file = path.join(cacheDir(), 'upload', `${hash}.webp`);
  if (existsSync(file)) return file;
  const st = await openModel(src, 512);
  try {
    const shots = await st.views(512);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, shots['three-quarter']);
  } finally {
    await st.close();
  }
  return file;
}

/* ---------- Poly Haven ---------- */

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

const polyhavenCandidate = (id: string, m: z.infer<typeof entry>): ModelCandidate => ({
  id: `polyhaven:${id}`, name: m.name, tags: m.tags.slice(0, 8), categories: m.categories, polycount: m.polycount ?? 0,
  thumb: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=320&height=320`,
  render: `https://cdn.polyhaven.com/asset_img/primary/${id}.png?height=900`,
  licence: 'CC0-1.0', credit: POLY_HAVEN_CREDIT, link: `https://polyhaven.com/a/${id}`, source: 'polyhaven',
});

/** Poly Haven's models that best match the words, most relevant first (name, then tags, then categories). */
export async function searchPolyHaven(query: string, count = 8): Promise<ModelCandidate[]> {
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
  return scored.map(({ id, m }) => polyhavenCandidate(id, m));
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

/** A Poly Haven model's 1k glTF and every file it names, downloaded once (with their checksums). */
async function polyHavenSource(id: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`"${id}" isn't a Poly Haven model id`);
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

/* ---------- every source together ---------- */

const khronosCandidate = (name: string): ModelCandidate | null => {
  const k = khronosByName(name);
  return k ? {
    id: `khronos:${k.name}`, name: k.title, tags: k.tags, categories: [], polycount: 0, thumb: khronosThumb(k.name), render: khronosThumb(k.name),
    licence: k.licence, credit: k.credit, link: khronosLink(k.name), source: 'khronos', note: k.variants ? `${k.variants} colourways of its own` : undefined,
  } : null;
};

const sketchfabCandidate = (m: SketchfabModel): ModelCandidate => ({
  id: `sketchfab:${m.uid}`, name: m.name, tags: [], categories: [], polycount: m.faces, thumb: m.thumb, render: m.thumb,
  licence: m.licence, credit: sketchfabCredit(m), link: m.link, source: 'sketchfab', note: `by ${m.author}`,
});

/**
 * The models that match the words, from every source Studio has: the person's own first (always all of them), then
 * the curated Khronos ones, Poly Haven's, and Sketchfab's when the operator gave a token.
 */
export async function searchModels(query: string, count = 8, slug?: string): Promise<ModelCandidate[]> {
  const own: ModelCandidate[] = [];
  if (slug) {
    for (const m of readOwnModels(slug).slice(0, 6)) {
      const thumb = await ownThumb(slug, m).catch(() => '');
      own.push({ id: `upload:${m.key}`, name: m.label || m.key, tags: [], categories: [], polycount: 0, thumb, render: thumb, licence: 'own', credit: '', link: '', source: 'upload', note: 'the business\'s own model' });
    }
  }
  const khronos = searchKhronos(query).slice(0, 3).map((k) => khronosCandidate(k.name)!).filter(Boolean);
  const ph = await searchPolyHaven(query, count).catch(() => [] as ModelCandidate[]);
  const sf = sketchfabOn() ? await searchSketchfab(query, 4).then((l) => l.map(sketchfabCandidate)).catch(() => [] as ModelCandidate[]) : [];
  return [...own, ...khronos, ...ph.slice(0, Math.max(3, count - khronos.length - sf.length)), ...sf];
}

/** One candidate by its id (for an id the agent saw in an earlier search, or a command line). */
export async function modelById(id: string, slug?: string): Promise<ModelCandidate | null> {
  const [kind, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  if (kind === 'khronos') return khronosCandidate(rest);
  if (kind === 'polyhaven') {
    const m = (await catalogue())[rest];
    return m ? polyhavenCandidate(rest, m) : null;
  }
  if (kind === 'upload' && slug) {
    const m = readOwnModels(slug).find((x) => x.key === rest);
    return m ? { id, name: m.label || m.key, tags: [], categories: [], polycount: 0, thumb: '', render: '', licence: 'own', credit: '', link: '', source: 'upload' } : null;
  }
  return null;
}

export function readModels(slug: string): SiteModel[] {
  try {
    return z.array(siteModelSchema).parse(JSON.parse(readFileSync(modelsFile(slug), 'utf8')));
  } catch {
    return [];
  }
}

export function writeModels(slug: string, list: SiteModel[]) {
  writeAtomic(modelsFile(slug), JSON.stringify(list, null, 2));
}

export function dropModel(slug: string, key: string) {
  writeModels(slug, readModels(slug).filter((m) => m.key !== key));
  rmSync(path.join(modelsDir(slug), key), { recursive: true, force: true });
}

/**
 * One GLB: meshopt geometry, WebP textures at `size` px. Materials stay apart (no palette) and named parts stay apart
 * (no join), so a look can paint a part and an exploded view can pull the parts away.
 */
async function optimise(input: string, output: string, size: number, simplify: boolean) {
  mkdirSync(path.dirname(output), { recursive: true });
  await run('bunx', [
    GLTF_TRANSFORM, 'optimize', input, output, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(size),
    '--palette', 'false', '--join-named', 'false', '--simplify', String(simplify), ...(simplify ? ['--simplify-ratio', '0.5', '--simplify-error', '0.002'] : []),
  ], { timeout: 600_000, maxBuffer: 16 * 1024 * 1024 });
}

/** A glTF with its files as one GLB (a Sketchfab zip), before it is optimised. */
const pack = (gltf: string, glb: string) => run('bunx', [GLTF_TRANSFORM, 'copy', gltf, glb], { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 }).then(() => undefined);

/** Where the model's source is on disk (downloaded the first time), and where its optimised copies are kept. */
async function sourceOf(slug: string, found: ModelCandidate): Promise<{ file: string; cache: string }> {
  const id = found.id.slice(found.id.indexOf(':') + 1);
  switch (found.source) {
    case 'polyhaven': return { file: await polyHavenSource(id), cache: path.join(cacheDir(), id) };
    case 'khronos': return { file: await khronosSource(id), cache: path.join(cacheDir(), 'khronos', id) };
    case 'sketchfab': return { file: await sketchfabSource(id, pack), cache: path.join(cacheDir(), 'sketchfab', id) };
    case 'ai': {
      const task = id.replace(/^meshy:/, '');
      return { file: await meshySource(task), cache: path.join(cacheDir(), 'meshy', task) };
    }
    case 'upload': {
      const m = readOwnModels(slug).find((x) => x.key === id);
      if (!m) throw new Error(`No uploaded model "${id}"`);
      const file = path.join(ownModelsDir(slug), path.basename(m.file));
      const hash = createHash('md5').update(readFileSync(file)).digest('hex').slice(0, 16);
      return { file, cache: path.join(cacheDir(), 'upload', hash) };
    }
  }
}

/** A model chosen for this site, made ready under `key`: optimised, looked at, rendered. */
/**
 * Makes a candidate into this site's model:<key>: one optimised GLB, Studio's renders of it, and what it is made of.
 * `flat`: for a 3D parallax site, which has no WebGL: also the model taken apart into pictures of its parts, and a
 * turn of it as stills (model-studio.ts renderCut, renderTurn).
 */
export async function prepareModel(slug: string, key: string, found: ModelCandidate, opts: { alt?: string; flat?: boolean } = {}): Promise<SiteModel> {
  const { file, cache } = await sourceOf(slug, found);
  const out = path.join(modelsDir(slug), key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const glb = path.join(out, 'model.glb');
  // made once per size in the cache: a second site choosing it costs nothing
  const cached = (size: number, simplify: boolean) => path.join(cache, `opt-${size}${simplify ? '-s' : ''}.glb`);
  let simplify = found.polycount > TRIANGLE_BUDGET;
  for (const size of [1024, 512]) {
    if (!existsSync(cached(size, simplify))) await optimise(file, cached(size, simplify), size, simplify);
    copyFileSync(cached(size, simplify), glb);
    if (statSync(glb).size <= MODEL_BUDGET) break;
  }
  if (statSync(glb).size > MODEL_BUDGET * 1.6) throw new Error(`it is still ${(statSync(glb).size / 1048576).toFixed(1)} MB after compressing: too heavy for a web page`);
  let st = await openModel(glb);
  if (st.info.triangles > TRIANGLE_BUDGET && !simplify) {
    // heavier than its listing said: simplify it once
    await st.close();
    simplify = true;
    if (!existsSync(cached(512, true))) await optimise(file, cached(512, true), 512, true);
    copyFileSync(cached(512, true), glb);
    st = await openModel(glb);
  }
  try {
    const files = await renderInto(st, out);
    const cut = opts.flat ? await renderCut(st, out) : undefined;
    const turn = opts.flat ? await renderTurn(st, out, 48, 960) : undefined;
    const model = siteModelSchema.parse({
      key, source: found.id, name: found.name, alt: opts.alt || found.name, credit: found.credit, licence: found.licence, link: found.link,
      triangles: st.info.triangles, bytes: statSync(glb).size, files: { glb: 'model.glb', ...files },
      materials: st.info.materials.map((name) => ({ name, area: '' })), meshes: st.info.meshes, variants: st.info.variants, size: st.info.size,
      ...(cut ? { cut } : {}), ...(turn ? { turn } : {}),
    });
    writeModels(slug, [...readModels(slug).filter((m) => m.key !== key), model]);
    return model;
  } finally {
    await st.close();
  }
}

/** A model made from the person's photo (Meshy), as a candidate the plan can prepare once it is ready. */
export function aiCandidate(task: string, name: string): ModelCandidate {
  return { id: `ai:meshy:${task}`, name, tags: [], categories: [], polycount: 60_000, thumb: '', render: '', licence: 'Meshy output (operator\'s plan)', credit: MESHY_CREDIT, link: '', source: 'ai' };
}

export { KHRONOS_MODELS };

if (import.meta.main) {
  const arg = (f: string) => { const i = process.argv.indexOf(f); return i > -1 ? process.argv[i + 1] : undefined; };
  const q = arg('--search');
  if (q) for (const c of await searchModels(q, 8, arg('--slug'))) console.log(`${c.id}  ${c.name}  ${c.polycount} tris  ${c.licence}  ${c.note ?? ''}`);
  const p = arg('--prepare');
  if (p) {
    const slug = process.argv[process.argv.indexOf('--prepare') + 2] ?? 'model-test';
    const found = await modelById(p, slug);
    if (!found) throw new Error('no such model');
    const t = Date.now();
    console.log(JSON.stringify(await prepareModel(slug, 'test', found), null, 1));
    console.log(`${Date.now() - t} ms`);
  }
  process.exit(0);
}
