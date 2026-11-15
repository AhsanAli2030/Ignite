/**
 * The surfaces a part can be painted in, as the light sees them. `normal` is how strongly the finish's own detail map
 * (public/media/finishes/<id>/normal.jpg, CC0 from ambientCG) shows where the model has no normal map of its own, and
 * `repeat` how many times it tiles across the part.
 */
export interface Finish {
  label: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
  transmission?: number;
  normal?: number;
  repeat?: number;
}

export const FINISHES = {
  leather: { label: 'Leather', roughness: 0.55, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.45, normal: 0.6, repeat: 5 },
  suede: { label: 'Suede', roughness: 0.95, metalness: 0, sheen: 1, sheenRoughness: 0.8, normal: 0.35, repeat: 7 },
  knit: { label: 'Knit', roughness: 0.9, metalness: 0, sheen: 0.6, sheenRoughness: 0.6, normal: 1, repeat: 9 },
  canvas: { label: 'Canvas', roughness: 0.85, metalness: 0, normal: 0.8, repeat: 8 },
  rubber: { label: 'Rubber', roughness: 0.7, metalness: 0, normal: 0.25, repeat: 4 },
  metal: { label: 'Polished metal', roughness: 0.12, metalness: 1 },
  'brushed-metal': { label: 'Brushed metal', roughness: 0.38, metalness: 1, normal: 0.4, repeat: 3 },
  gloss: { label: 'Gloss', roughness: 0.15, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 },
  matte: { label: 'Matte', roughness: 0.82, metalness: 0 },
  velvet: { label: 'Velvet', roughness: 0.9, metalness: 0, sheen: 1, sheenRoughness: 0.35, normal: 0.3, repeat: 6 },
  wood: { label: 'Wood', roughness: 0.6, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4, normal: 0.5, repeat: 2 },
  glass: { label: 'Glass', roughness: 0.04, metalness: 0, transmission: 1 },
} as const satisfies Record<string, Finish>;

export type FinishId = keyof typeof FINISHES;
export const FINISH_IDS = Object.keys(FINISHES) as FinishId[];
/** The finishes with a detail map in public/media/finishes/. */
export const DETAILED = FINISH_IDS.filter((id) => 'normal' in FINISHES[id]);
