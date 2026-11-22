/**
 * Two 3D model sources that need the Studio operator's own key, and are off without one:
 *
 * - Sketchfab (SKETCHFAB_API_TOKEN, the operator's own account token: Sketchfab's terms want downloads made with the
 *   downloading person's own account). Only downloadable models licensed CC0 or CC BY: no NonCommercial (sites are
 *   businesses) and no NoDerivatives (a site recolours its models). Each is credited with its author and a link.
 * - Meshy image-to-3D (MESHY_API_KEY): a 3D model made from one of the person's own product photos. A paid plan's
 *   output is the operator's to use commercially; it takes a minute or three and costs credits, so only the plan asks.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { ROOT } from './common.ts';

const cache = (...p: string[]) => path.join(ROOT, 'studio-data', 'model-cache', ...p);

function save(file: string, data: Buffer) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
}

/* ---------- Sketchfab ---------- */

const SKETCHFAB = 'https://api.sketchfab.com/v3';
export const sketchfabOn = () => Boolean(process.env.SKETCHFAB_API_TOKEN?.trim());

export type SketchfabModel = { uid: string; name: string; author: string; licence: 'CC0-1.0' | 'CC-BY-4.0'; faces: number; thumb: string; link: string };

const ALLOWED: Record<string, SketchfabModel['licence']> = { cc0: 'CC0-1.0', by: 'CC-BY-4.0' };

type SfResult = {
  uid: string; name: string; viewerUrl?: string; faceCount?: number;
  user?: { displayName?: string; username?: string };
  license?: { slug?: string; label?: string } | string;
  thumbnails?: { images?: { url: string; width: number }[] };
};

/** Downloadable CC0 and CC BY models for the words, with a thumbnail each. */
export async function searchSketchfab(query: string, count = 8): Promise<SketchfabModel[]> {
  const out: SketchfabModel[] = [];
  for (const licence of ['by', 'cc0']) {
    const u = new URL(`${SKETCHFAB}/search`);
    u.search = new URLSearchParams({ type: 'models', q: query, downloadable: 'true', license: licence, count: String(count), sort_by: '-likeCount' }).toString();
    const r = await fetch(u, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Sketchfab said ${r.status}`);
    const j = (await r.json()) as { results?: SfResult[] };
    for (const m of j.results ?? []) {
      const slug = typeof m.license === 'string' ? m.license : m.license?.slug ?? licence;
      const lic = ALLOWED[slug];
      if (!lic) continue;
      const imgs = [...(m.thumbnails?.images ?? [])].sort((a, b) => Math.abs(a.width - 480) - Math.abs(b.width - 480));
      out.push({ uid: m.uid, name: m.name, author: m.user?.displayName || m.user?.username || 'unknown', licence: lic, faces: m.faceCount ?? 0, thumb: imgs[0]?.url ?? '', link: m.viewerUrl ?? `https://sketchfab.com/3d-models/${m.uid}` });
    }
  }
  return out.filter((m) => m.faces <= 600_000).sort((a, b) => a.faces - b.faces).slice(0, count);
}

export const sketchfabCredit = (m: SketchfabModel) => `"${m.name}" by ${m.author} (${m.licence === 'CC0-1.0' ? 'CC0' : 'CC BY 4.0'}), via Sketchfab`;

/** The model as a GLB in the cache: Sketchfab's own GLB, or its glTF zip packed into one by gltf-transform. */
export async function sketchfabSource(uid: string, pack: (gltf: string, glb: string) => Promise<void>): Promise<string> {
  if (!/^[a-f0-9]{32}$/.test(uid)) throw new Error(`"${uid}" isn't a Sketchfab model id`);
  const dir = cache('sketchfab', uid);
  const glb = path.join(dir, 'source.glb');
  if (existsSync(glb)) return glb;
  const token = process.env.SKETCHFAB_API_TOKEN?.trim();
  if (!token) throw new Error('Sketchfab needs SKETCHFAB_API_TOKEN in studio/api/.env');
  const r = await fetch(`${SKETCHFAB}/models/${uid}/download`, { headers: { Authorization: `Token ${token}` }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Sketchfab download said ${r.status}${r.status === 401 ? ' (check the token)' : ''}`);
  // the links last minutes: used now, never kept
  const links = (await r.json()) as { glb?: { url: string }; gltf?: { url: string } };
  if (links.glb?.url) {
    const data = Buffer.from(await (await fetch(links.glb.url, { signal: AbortSignal.timeout(300_000) })).arrayBuffer());
    if (data.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error('Sketchfab sent something that isn\'t a GLB');
    save(glb, data);
    return glb;
  }
  if (!links.gltf?.url) throw new Error('Sketchfab offers no glTF for this model');
  const zip = new Uint8Array(await (await fetch(links.gltf.url, { signal: AbortSignal.timeout(300_000) })).arrayBuffer());
  const files = unzipSync(zip);
  const unpacked = path.join(dir, 'gltf');
  let main = '';
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/') || name.includes('..') || path.isAbsolute(name)) continue;
    const to = path.join(unpacked, name);
    if (!to.startsWith(unpacked + path.sep)) continue;
    save(to, Buffer.from(data));
    if (name.endsWith('.gltf') && (!main || name.split('/').length < main.split('/').length)) main = to;
  }
  if (!main) throw new Error('Sketchfab\'s zip has no .gltf');
  JSON.parse(strFromU8(new Uint8Array(readFileSync(main))));
  await pack(main, glb);
  return glb;
}

/* ---------- Meshy image-to-3D ---------- */

const MESHY = 'https://api.meshy.ai/openapi/v1/image-to-3d';
export const meshyOn = () => Boolean(process.env.MESHY_API_KEY?.trim());
export const MESHY_CREDIT = '3D model made with Meshy from the business\'s own photo';

/** Starts a model from a photo (bytes and their type); returns the task id. */
export async function meshyStart(photo: Buffer, mime: string): Promise<string> {
  const key = process.env.MESHY_API_KEY?.trim();
  if (!key) throw new Error('Making a model from a photo needs MESHY_API_KEY in studio/api/.env');
  const r = await fetch(MESHY, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: `data:${mime};base64,${photo.toString('base64')}`, enable_pbr: true, should_remesh: true, should_texture: true, target_polycount: 60_000 }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Meshy said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { result?: string };
  if (!j.result) throw new Error('Meshy gave no task');
  return j.result;
}

/** Waits for a task (up to ten minutes) and returns its GLB in the cache. */
export async function meshySource(task: string): Promise<string> {
  if (!/^[\w-]{8,80}$/.test(task)) throw new Error(`"${task}" isn't a Meshy task`);
  const glb = cache('meshy', task, 'source.glb');
  if (existsSync(glb)) return glb;
  const key = process.env.MESHY_API_KEY?.trim();
  if (!key) throw new Error('Meshy needs MESHY_API_KEY');
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until) {
    const r = await fetch(`${MESHY}/${task}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Meshy said ${r.status}`);
    const j = (await r.json()) as { status?: string; model_urls?: { glb?: string }; task_error?: { message?: string } };
    if (j.status === 'SUCCEEDED' && j.model_urls?.glb) {
      const data = Buffer.from(await (await fetch(j.model_urls.glb, { signal: AbortSignal.timeout(300_000) })).arrayBuffer());
      if (data.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error('Meshy sent something that isn\'t a GLB');
      save(glb, data);
      return glb;
    }
    if (j.status === 'FAILED' || j.status === 'CANCELED' || j.status === 'EXPIRED') throw new Error(`Meshy couldn't make it: ${j.task_error?.message ?? j.status}`);
    await new Promise((r) => setTimeout(r, 6000));
  }
  throw new Error('Meshy took longer than ten minutes');
}
