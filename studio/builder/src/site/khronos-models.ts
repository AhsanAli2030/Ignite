/**
 * Khronos's glTF sample models that a real business could show: a curated list, each checked against its
 * Models/<Name>/metadata.json for its licence and owner. Left out on purpose: the ones carrying Khronos, DGG or UX3D logo
 * marks (ChronographWatch, SunglassesKhronos, CarConcept, AntiqueCamera; a licence covers the model, not the trademarks)
 * and DamagedHelmet (made from a non-commercial original).
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './common.ts';

const RAW = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models';

export type KhronosModel = { name: string; title: string; tags: string[]; licence: 'CC0-1.0' | 'CC-BY-4.0'; credit: string; variants?: number };

export const KHRONOS_MODELS: KhronosModel[] = [
  { name: 'MaterialsVariantsShoe', title: 'Sneaker, three colourways', tags: ['shoe', 'sneaker', 'trainer', 'running', 'footwear', 'fashion', 'sport', 'apparel'], licence: 'CC-BY-4.0', credit: 'Materials Variants Shoe © 2021 Shopify, CC BY 4.0', variants: 3 },
  { name: 'SheenChair', title: 'Velvet lounge chair, two colourways', tags: ['chair', 'armchair', 'velvet', 'furniture', 'interior', 'lounge', 'seat'], licence: 'CC0-1.0', credit: 'Sheen Chair by Eric Chadwick / Wayfair (CC0)', variants: 2 },
  { name: 'GlamVelvetSofa', title: 'Velvet sofa, five colourways', tags: ['sofa', 'couch', 'velvet', 'furniture', 'interior', 'living', 'seat'], licence: 'CC-BY-4.0', credit: 'Glam Velvet Sofa © 2021 Wayfair LLC, Eric Chadwick, CC BY 4.0', variants: 5 },
  { name: 'SheenWoodLeatherSofa', title: 'Wood and leather sofa', tags: ['sofa', 'couch', 'leather', 'wood', 'furniture', 'interior', 'seat'], licence: 'CC-BY-4.0', credit: 'Sheen Wood Leather Sofa © 2024 Darmstadt Graphics Group, Eric Chadwick (from Fran Calvente, CC0), CC BY 4.0' },
  { name: 'ChairDamaskPurplegold', title: 'Damask dining chair', tags: ['chair', 'dining', 'damask', 'furniture', 'interior', 'seat', 'upholstery'], licence: 'CC-BY-4.0', credit: 'Chair Damask Purplegold © 2021 Wayfair, Eric Chadwick, CC BY 4.0' },
  { name: 'IridescenceLamp', title: 'Iridescent table lamp', tags: ['lamp', 'light', 'lighting', 'table', 'interior', 'decor', 'glass'], licence: 'CC-BY-4.0', credit: 'Iridescence Lamp © 2022 Wayfair LLC, Eric Chadwick, CC BY 4.0' },
  { name: 'AnisotropyBarnLamp', title: 'Brushed metal barn lamp', tags: ['lamp', 'light', 'lighting', 'pendant', 'metal', 'industrial', 'interior'], licence: 'CC-BY-4.0', credit: 'Anisotropy Barn Lamp © 2023 Wayfair LLC, Eric Chadwick, CC BY 4.0' },
  { name: 'ToyCar', title: 'Toy car', tags: ['toy', 'car', 'kids', 'children', 'play', 'vehicle', 'gift'], licence: 'CC0-1.0', credit: 'Toy Car by Guido Odendahl and Eric Chadwick (CC0)' },
  { name: 'BoomBox', title: 'Retro boombox', tags: ['boombox', 'radio', 'speaker', 'music', 'audio', 'retro', 'electronics'], licence: 'CC0-1.0', credit: 'Boom Box by Microsoft (CC0)' },
  { name: 'Lantern', title: 'Old lantern', tags: ['lantern', 'lamp', 'light', 'outdoor', 'camping', 'vintage', 'garden'], licence: 'CC0-1.0', credit: 'Lantern by Microsoft and sbtron (CC0)' },
  { name: 'WaterBottle', title: 'Metal water bottle', tags: ['bottle', 'water', 'drink', 'flask', 'sport', 'outdoor', 'metal'], licence: 'CC0-1.0', credit: 'Water Bottle by Microsoft (CC0)' },
  { name: 'CommercialRefrigerator', title: 'Glass-door drinks fridge', tags: ['fridge', 'refrigerator', 'drinks', 'shop', 'cafe', 'store', 'appliance'], licence: 'CC-BY-4.0', credit: 'Commercial Refrigerator © 2025 Darmstadt Graphics Group, Eric Chadwick; from "Commercial Fridge" by Sean Thomas, CC BY 4.0' },
];

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const stem = (w: string) => w.replace(/(ies|es|s)$/, '');

export const khronosThumb = (name: string) => `${RAW}/${name}/screenshot/screenshot.jpg`;
export const khronosLink = (name: string) => `https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/${name}`;

/** The curated models that match the words (title and tags), best first. */
export function searchKhronos(query: string): KhronosModel[] {
  const want = [...new Set(words(query).map(stem))];
  return KHRONOS_MODELS.map((m) => {
    const t = [...words(m.title), ...m.tags.flatMap(words)].map(stem);
    return { m, score: want.filter((w) => t.includes(w)).length };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.m);
}

export const khronosByName = (name: string) => KHRONOS_MODELS.find((m) => m.name === name) ?? null;

/** The model's GLB, downloaded once into studio-data/model-cache/khronos/<Name>/source.glb. */
export async function khronosSource(name: string): Promise<string> {
  if (!khronosByName(name)) throw new Error(`"${name}" isn't one of the Khronos models Studio uses`);
  const dir = path.join(ROOT, 'studio-data', 'model-cache', 'khronos', name);
  const file = path.join(dir, 'source.glb');
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const r = await fetch(`${RAW}/${name}/glTF-Binary/${name}.glb`, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`Khronos said ${r.status} for ${name}`);
  const data = Buffer.from(await r.arrayBuffer());
  if (data.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error(`${name} didn't arrive as a GLB`);
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
  return file;
}
