/**
 * What the Plan says about a chosen model, checked against the model itself in the model studio:
 *   - its parts: which material is the upper, the sole, the frame (only named parts can be painted);
 *   - its looks (colourways): one of its own variants, or parts painted in a colour and a finish;
 *   - its hotspots: features picked on Studio's renders (a view, x and y across it), resolved to points on its surface.
 * Returns pictures for the agent to check: the dots where they landed, and each look as the site will paint it.
 *
 *   lookAtModel(slug, key)               → its views with a grid, each material lit in turn, its variants
 *   setModelDetails(slug, key, details)  → the record updated in models.json, and those pictures
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { MODEL_VIEWS, modelHotspotSchema, modelLookSchema, type ModelView, type SiteModel } from 'studio-shared';
import { z } from 'zod';
import { modelsDir, readModels, writeModels } from './model-source.ts';
import { openModel, renderCut, renderTurn } from './model-studio.ts';

export type Picture = { label: string; data: Buffer; mime: 'image/webp' | 'image/png' };

export const modelDetailsSchema = z.object({
  parts: z.array(z.object({ material: z.string(), area: z.string().min(1).max(30) })).max(16).optional(),
  looks: z.array(modelLookSchema).max(8).optional(),
  hotspots: z.array(modelHotspotSchema.pick({ id: true, title: true, text: true, view: true, x: true, y: true })).max(8).optional(),
  /** On a site that is also 3D Parallax: the look (by name) its parts and turn are drawn in, to match the live pieces. */
  pictures: z.string().optional(),
});
export type ModelDetails = z.infer<typeof modelDetailsSchema>;

const glbOf = (slug: string, m: SiteModel) => path.join(modelsDir(slug), m.key, m.files.glb);

/** Everything the agent needs to describe a model: its views gridded in tenths, each material lit, each variant. */
export async function lookAtModel(slug: string, key: string): Promise<{ text: string; pictures: Picture[] }> {
  const m = readModels(slug).find((x) => x.key === key);
  if (!m) throw new Error(`model:${key} isn't ready (choose it first, and wait for it)`);
  const st = await openModel(glbOf(slug, m), 768);
  try {
    const grids = await st.grids(640);
    const masks = m.materials.length > 1 ? await st.masks(320) : [];
    const variants = m.variants.length ? await st.variants(320) : [];
    const pictures: Picture[] = [
      ...MODEL_VIEWS.map((v) => ({ label: `view "${v}" (grid in tenths: x across, y down)`, data: grids[v], mime: 'image/webp' as const })),
      ...masks.map((x) => ({ label: `material "${x.name}" lit red`, data: x.image, mime: 'image/webp' as const })),
      ...variants.map((x) => ({ label: `its own variant "${x.name}"`, data: x.image, mime: 'image/webp' as const })),
    ];
    const text = [
      `model:${key} — ${m.name}: ${m.triangles.toLocaleString('en')} triangles, ${m.meshes} separate mesh${m.meshes === 1 ? '' : 'es'}${m.meshes >= 3 ? ' (an exploded view can pull them apart)' : ''}.`,
      `Materials (paintable parts, by name): ${m.materials.map((x) => `"${x.name}"${x.area ? ` = ${x.area}` : ''}`).join(', ') || 'none'}.`,
      m.variants.length ? `Its own colourways (variants): ${m.variants.map((v) => `"${v}"`).join(', ')}.` : 'It has no colourways of its own: looks paint its parts.',
      `Already set: ${m.looks.length} looks, ${m.hotspots.length} hotspots.`,
    ].join('\n');
    return { text, pictures };
  } finally {
    await st.close();
  }
}

/** Checks the details against the model, resolves the hotspots, saves them, and shows the result. */
export async function setModelDetails(slug: string, key: string, input: ModelDetails): Promise<{ ok: boolean; problems: string[]; pictures: Picture[]; model?: SiteModel }> {
  const list = readModels(slug);
  const m = list.find((x) => x.key === key);
  if (!m) return { ok: false, problems: [`model:${key} isn't ready (choose it first, and wait for it)`], pictures: [] };
  const problems: string[] = [];
  const names = new Set(m.materials.map((x) => x.name));
  for (const p of input.parts ?? []) if (!names.has(p.material)) problems.push(`part "${p.area}": there is no material "${p.material}" (its materials: ${[...names].map((n) => `"${n}"`).join(', ')})`);
  for (const l of input.looks ?? []) {
    if (l.variant && !m.variants.includes(l.variant)) problems.push(`look "${l.name}": no variant "${l.variant}" (its variants: ${m.variants.map((v) => `"${v}"`).join(', ') || 'none'})`);
    for (const mat of Object.keys(l.paint ?? {})) if (!names.has(mat)) problems.push(`look "${l.name}": no material "${mat}" to paint`);
  }
  const ids = new Set<string>();
  for (const h of input.hotspots ?? []) {
    if (ids.has(h.id)) problems.push(`two hotspots are "${h.id}"`);
    ids.add(h.id);
  }
  if (problems.length) return { ok: false, problems, pictures: [] };

  const st = await openModel(glbOf(slug, m), 768);
  try {
    const spots = input.hotspots ?? m.hotspots.map(({ id, title, text, view, x, y }) => ({ id, title, text, view, x, y }));
    const hits = input.hotspots ? await st.resolve(input.hotspots.map((h) => ({ view: h.view as ModelView, x: h.x, y: h.y }))) : m.hotspots.map((h) => ({ point: h.point, normal: h.normal }));
    const hotspots = spots.flatMap((h, i) => {
      const hit = hits[i];
      if (!hit) {
        problems.push(`hotspot "${h.id}" at x ${h.x}, y ${h.y} on the ${h.view} view misses the model: pick a point on it`);
        return [];
      }
      return [{ ...h, text: h.text ?? '', point: hit.point, normal: hit.normal }];
    });
    if (problems.length) return { ok: false, problems, pictures: [] };
    const areas = new Map((input.parts ?? []).map((p) => [p.material, p.area]));
    const next: SiteModel = {
      ...m,
      materials: input.parts ? m.materials.map((x) => ({ name: x.name, area: areas.get(x.name) ?? '' })) : m.materials,
      looks: input.looks ?? m.looks,
      hotspots,
    };
    writeModels(slug, list.map((x) => (x.key === key ? next : x)));
    const pictures: Picture[] = [];
    // the dots on the views they were picked on, numbered in order
    const byView = new Map<ModelView, { n: number; point: [number, number, number] }[]>();
    hotspots.forEach((h, i) => byView.set(h.view, [...(byView.get(h.view) ?? []), { n: i + 1, point: h.point }]));
    for (const [view, pts] of byView) pictures.push({ label: `hotspots on the ${view} view`, data: await st.dots(view, pts, 560), mime: 'image/webp' });
    if (input.looks) for (const l of next.looks.slice(0, 6)) pictures.push({ label: `look "${l.name}"`, data: await st.look({ variant: l.variant, paint: l.paint }, 320), mime: 'image/webp' });
    return { ok: true, problems: [], pictures, model: next };
  } finally {
    await st.close();
  }
}

/**
 * Draws a model's parallax pictures (its parts and its turn) again, in one of its looks, so a site that shows it both
 * taken apart and live shows the same thing. The parts keep their order: the geometry is the same.
 */
export async function redrawFlat(slug: string, key: string, lookName: string | null): Promise<SiteModel> {
  const m = readModels(slug).find((x) => x.key === key);
  if (!m) throw new Error(`model:${key} isn't ready`);
  const look = lookName ? m.looks.find((l) => l.name === lookName) : null;
  if (lookName && !look) throw new Error(`model:${key} has no look "${lookName}" (${m.looks.map((l) => `"${l.name}"`).join(', ') || 'none'})`);
  const st = await openModel(glbOf(slug, m));
  try {
    await st.wear(look ? { variant: look.variant, paint: look.paint } : null);
    const dir = path.join(modelsDir(slug), key);
    const cut = m.cut?.length ? await renderCut(st, dir) : undefined;
    const turn = m.turn ? await renderTurn(st, dir, m.turn.frames, m.turn.size) : undefined;
    const next: SiteModel = { ...m, ...(cut ? { cut } : {}), ...(turn ? { turn } : {}) };
    writeModels(slug, readModels(slug).map((x) => (x.key === key ? next : x)));
    return next;
  } finally {
    await st.close();
  }
}

if (import.meta.main) {
  const [slug, key, json] = process.argv.slice(2);
  if (!json) {
    const r = await lookAtModel(slug, key);
    console.log(r.text, r.pictures.map((p) => p.label));
  } else {
    const r = await setModelDetails(slug, key, modelDetailsSchema.parse(JSON.parse(json)));
    console.log(JSON.stringify({ ok: r.ok, problems: r.problems, pictures: r.pictures.map((p) => p.label), hotspots: r.model?.hotspots }, null, 1));
    const out = process.env.OUT;
    if (out) for (const [i, p] of r.pictures.entries()) writeFileSync(path.join(out, `detail-${i}.webp`), p.data);
  }
  process.exit(0);
}

/**
 * A model taken apart for a parallax page, as the agent sees it: the whole with each part's number where its leader
 * line starts, then each part alone, numbered. A parts-breakdown card names its part by that number.
 */
export async function modelPartsSheet(slug: string, key: string): Promise<{ text: string; pictures: Picture[] }> {
  const m = readModels(slug).find((x) => x.key === key);
  if (!m) throw new Error(`model:${key} isn't chosen`);
  if (!m.cut?.length) throw new Error(`model:${key} wasn't taken apart (it has ${m.meshes} part${m.meshes === 1 ? '' : 's'}): choose a model with three or more separate parts, or use scroll-turn`);
  const dir = path.join(modelsDir(slug), key, 'cut');
  const sharp = (await import('sharp')).default;
  const size = 720;
  const dots = m.cut.map((p, i) => {
    const x = Math.round(p.anchor[0] * size), y = Math.round(p.anchor[1] * size);
    return `<circle cx="${x}" cy="${y}" r="15" fill="#e11d48" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 6}" font-size="17" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">${i + 1}</text>`;
  }).join('');
  const whole = await sharp({ create: { width: size, height: size, channels: 3, background: '#f2f1ee' } })
    .composite([{ input: await sharp(path.join(dir, 'whole.webp')).resize(size, size).toBuffer() }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${dots}</svg>`) }])
    .webp({ quality: 82 }).toBuffer();
  const tile = 220;
  const tiles = await Promise.all(m.cut.map(async (p, i) => {
    const img = await sharp(path.join(dir, p.file)).resize(tile - 20, tile - 44, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="34"><text x="10" y="24" font-size="18" font-family="sans-serif" font-weight="700" fill="#e11d48">${i + 1}</text><text x="34" y="24" font-size="13" font-family="sans-serif" fill="#333">${(p.materials[0] ?? p.meshes[0] ?? '').replace(/[<&>]/g, '').slice(0, 26)}</text></svg>`);
    return sharp({ create: { width: tile, height: tile, channels: 3, background: '#f2f1ee' } }).composite([{ input: label, top: 0, left: 0 }, { input: img, top: 38, left: 10 }]).png().toBuffer();
  }));
  const cols = 4;
  const rows = Math.ceil(tiles.length / cols);
  const sheet = await sharp({ create: { width: tile * cols, height: tile * rows, channels: 3, background: '#ffffff' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * tile, top: Math.floor(i / cols) * tile }))).webp({ quality: 80 }).toBuffer();
  const text = [
    `model:${key} comes apart into ${m.cut.length} parts${m.turn ? ', and has a turn for scroll-turn' : ''}. Their numbers (farthest first) are what a parts-breakdown card names as copy.items[].part.`,
    ...m.cut.map((p, i) => `${i + 1}: materials ${p.materials.join(', ') || 'none'}; meshes ${p.meshes.filter(Boolean).join(', ') || 'unnamed'}`),
    'Name each part by what you see in the pictures, not by its material name. Only give a card to a part a visitor would care about; a crumb needs none.',
  ].join('\n');
  return { text, pictures: [{ label: 'The whole, each part numbered where its line starts', data: whole, mime: 'image/webp' }, { label: 'Each part alone', data: sheet, mime: 'image/webp' }] };
}
