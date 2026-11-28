/**
 * 3D models for sites with live 3D (a brief whose experience is `webgl`): ready-made models taken from a library, or the person's own, and shown as they
 * are (2026-11-27: "taken from somewhere, no self creation"). One is downloaded, compressed once into a small GLB the site serves itself (meshopt geometry,
 * WebP textures), described from its own file, with the library's own preview as its still. Studio draws nothing of it.
 *
 *   upload:<key>         the person's own model (.glb), uploaded on the interview (site-specs/<slug>/own-models/)
 *   khronos:<Name>       a curated Khronos sample model (khronos-models.ts): a sneaker, sofas, chairs, lamps …
 *   polyhaven:<id>       Poly Haven's CC0 models: furniture, props, food, plants, tools, lighting
 *   sketchfab:<uid>      CC0 / CC BY models on Sketchfab, with the operator's own token (remote-models.ts)
 *
 *   searchModels(query, slug)        → candidates the Plan agent looks at, each with a picture
 *   prepareModel(slug, key, found)   → site-specs/<slug>/models/<key>/{model.glb, poster.png} + models.json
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
import sharp from 'sharp';
import { meshySource, searchSketchfab, sketchfabCredit, sketchfabOn, sketchfabSource, type SketchfabModel } from './remote-models.ts';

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
      own.push({ id: `upload:${m.key}`, name: m.label || m.key, tags: [], categories: [], polycount: 0, thumb: '', render: '', licence: 'own', credit: '', link: '', source: 'upload', note: 'the business\'s own model (no preview picture: go by its name)' });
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

/** The longest a site waits for a model (its download and its one compression): past it, its pages show photographs instead. */
const PREPARE_LIMIT = 60_000;

type GlbInfo = { triangles: number; meshes: number; materials: string[]; variants: string[] };

/** What a GLB is made of, read from its own header (its JSON chunk): no browser, nothing drawn. */
export function glbInfo(file: string): GlbInfo {
  const buf = readFileSync(file);
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('it isn\'t a GLB file');
  const length = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + length)) as {
    accessors?: { count: number }[];
    meshes?: { primitives?: { indices?: number; mode?: number; attributes?: { POSITION?: number } }[] }[];
    nodes?: { mesh?: number }[];
    materials?: { name?: string }[];
    extensions?: { KHR_materials_variants?: { variants?: { name?: string }[] } };
  };
  const count = (i: number | undefined) => (i === undefined ? 0 : json.accessors?.[i]?.count ?? 0);
  // a mesh's primitives count once for every node that shows it
  const shown = (json.nodes ?? []).flatMap((n) => (n.mesh === undefined ? [] : [json.meshes?.[n.mesh]])).filter(Boolean);
  const prims = shown.flatMap((m) => m!.primitives ?? []);
  return {
    triangles: Math.round(prims.reduce((n, p) => n + ((p.mode ?? 4) === 4 ? count(p.indices ?? p.attributes?.POSITION) / 3 : 0), 0)),
    // (as three.js counts them: each primitive is a mesh of its own)
    meshes: prims.length,
    materials: (json.materials ?? []).map((m, i) => m.name || `material-${i + 1}`),
    variants: (json.extensions?.KHR_materials_variants?.variants ?? []).flatMap((v) => (v.name ? [v.name] : [])),
  };
}

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/**
 * The model's own colourways (KHR_materials_variants) as the looks the 3D pieces offer as swatches: each by its own name, its swatch the main colour of the
 * material it puts on (that material's texture inside the file, else its base colour). Only what the model came with: nothing is painted.
 */
export async function ownColourways(file: string): Promise<{ name: string; swatch: string; variant: string }[]> {
  const buf = readFileSync(file);
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength)) as {
    meshes?: { primitives?: { extensions?: { KHR_materials_variants?: { mappings?: { material: number; variants: number[] }[] } } }[] }[];
    materials?: { pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number } } }[];
    textures?: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
    images?: { bufferView?: number }[];
    bufferViews?: { byteOffset?: number; byteLength: number }[];
    extensions?: { KHR_materials_variants?: { variants?: { name?: string }[] } };
  };
  const bin = 20 + jsonLength + 8;   // (the binary chunk's data, after its own length and type)
  const names = (json.extensions?.KHR_materials_variants?.variants ?? []).map((v) => v.name ?? '');
  if (names.filter(Boolean).length < 2) return [];
  const mappings = (json.meshes ?? []).flatMap((m) => m.primitives ?? []).flatMap((x) => x.extensions?.KHR_materials_variants?.mappings ?? []);
  const colourOf = async (index: number): Promise<string> => {
    const mat = json.materials?.[mappings.find((x) => x.variants.includes(index))?.material ?? -1];
    const tex = json.textures?.[mat?.pbrMetallicRoughness?.baseColorTexture?.index ?? -1];
    const view = json.bufferViews?.[json.images?.[tex?.extensions?.EXT_texture_webp?.source ?? tex?.source ?? -1]?.bufferView ?? -1];
    if (view) {
      try {
        const at = bin + (view.byteOffset ?? 0);
        // the colour that tells it apart: a texture's commonest pixel is often its dark trim, so each pixel counts by how coloured it is
        const px = await sharp(buf.subarray(at, at + view.byteLength)).resize(64, 64, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i + 2 < px.length; i += 3) {
          const hi = Math.max(px[i], px[i + 1], px[i + 2]), lo = Math.min(px[i], px[i + 1], px[i + 2]);
          const w = ((hi - lo) / 255) ** 2 + 0.002;
          r += px[i] * w; g += px[i + 1] * w; b += px[i + 2] * w; n += w;
        }
        return `#${hex2(r / n)}${hex2(g / n)}${hex2(b / n)}`;
      } catch { /* its base colour */ }
    }
    const [r, g, b] = mat?.pbrMetallicRoughness?.baseColorFactor ?? [0.55, 0.55, 0.55];
    return `#${hex2(r * 255)}${hex2(g * 255)}${hex2(b * 255)}`;
  };
  const title = (x: string) => x.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40);
  return Promise.all(names.map(async (variant, i) => ({ variant, name: title(variant), swatch: await colourOf(i) })).slice(0, 8)).then((all) => all.filter((x) => x.variant));
}

/** The still shown before the model draws: the library's own preview picture of it; a clear one where it has none (the site's surface shows). */
async function libraryPoster(found: ModelCandidate, to: string): Promise<void> {
  const from = found.render || found.thumb;
  try {
    if (/^https:/.test(from)) {
      await sharp(Buffer.from(await (await get(from, 20_000)).arrayBuffer())).resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).png().toFile(to);
      return;
    }
    if (from && existsSync(from)) { await sharp(from).png().toFile(to); return; }
  } catch { /* the clear one */ }
  await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toFile(to);
}

/**
 * A ready-made model taken for a site as `model:<key>`, used as it is (2026-11-27: "taken from somewhere, no self creation"): downloaded from its library
 * (once), compressed for the web (once, kept), described from its own file, with the library's own preview as its still. Studio draws nothing of it and
 * makes nothing from it: no views, no parts cut out, no turn in stills, no painted looks.
 */
async function prepare(slug: string, key: string, found: ModelCandidate, opts: { alt?: string }): Promise<SiteModel> {
  const { file, cache } = await sourceOf(slug, found);
  const out = path.join(modelsDir(slug), key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const glb = path.join(out, 'model.glb');
  if (file.endsWith('.glb') && statSync(file).size <= MODEL_BUDGET && found.polycount <= TRIANGLE_BUDGET) copyFileSync(file, glb);   // light enough as it comes
  else {
    // made once per size in the cache: a second site choosing it costs nothing
    const cached = (size: number, simplify: boolean) => path.join(cache, `opt-${size}${simplify ? '-s' : ''}.glb`);
    const simplify = found.polycount > TRIANGLE_BUDGET;
    for (const size of [1024, 512]) {
      if (!existsSync(cached(size, simplify))) await optimise(file, cached(size, simplify), size, simplify);
      copyFileSync(cached(size, simplify), glb);
      if (statSync(glb).size <= MODEL_BUDGET) break;
    }
  }
  if (statSync(glb).size > MODEL_BUDGET * 1.6) throw new Error(`it is still ${(statSync(glb).size / 1048576).toFixed(1)} MB after compressing: too heavy for a web page`);
  const info = glbInfo(glb);
  await libraryPoster(found, path.join(out, 'poster.png'));
  const model = siteModelSchema.parse({
    key, source: found.id, name: found.name, alt: opts.alt || found.name, credit: found.credit, licence: found.licence, link: found.link,
    triangles: info.triangles, bytes: statSync(glb).size, files: { glb: 'model.glb', poster: 'poster.png' },
    materials: info.materials.map((name) => ({ name, area: '' })), meshes: info.meshes, variants: info.variants,
    looks: await ownColourways(glb).catch(() => []),
  });
  writeModels(slug, [...readModels(slug).filter((m) => m.key !== key), model]);
  return model;
}

/** `prepare`, within PREPARE_LIMIT: a page never waits longer for a model. */
export async function prepareModel(slug: string, key: string, found: ModelCandidate, opts: { alt?: string } = {}): Promise<SiteModel> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`it wasn't ready in ${PREPARE_LIMIT / 1000} s: use a photograph instead`)), PREPARE_LIMIT); });
  try {
    return await Promise.race([prepare(slug, key, found, opts), late]);
  } finally {
    clearTimeout(timer);
  }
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
