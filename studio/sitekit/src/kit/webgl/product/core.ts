/**
 * What every showroom piece does to a model, without React: normalise it, list its materials, frame it from the fixed
 * views, switch its variants and paint its parts. Studio's builder renders a model with these same functions (its model
 * studio page bundles this file), so a render it made, a hotspot it placed and the first frame on the site all agree.
 */
import * as THREE from 'three';
import { FINISHES, type Finish, type FinishId } from './finishes';

export const VIEWS = ['front', 'side', 'back', 'top', 'three-quarter'] as const;
export type ViewId = (typeof VIEWS)[number];

/** The camera's vertical field of view, for every view and piece. */
export const FOV = 30;

/** Where each view looks from (towards the model's centre), before it is set at the framing distance. */
const DIRECTION: Record<ViewId, [number, number, number]> = {
  front: [0, 0.1, 1],
  side: [1, 0.1, 0],
  back: [0, 0.1, -1],
  top: [0, 1, 0.22],
  'three-quarter': [0.95, 0.45, 1.15],
};

/** How far the camera stands so a sphere of `radius` fills the frame of `aspect` (width / height), with a margin. */
export function frameDistance(radius: number, aspect: number, margin = 1.08, fov = FOV): number {
  const v = THREE.MathUtils.degToRad(fov) / 2;
  const h = Math.atan(Math.tan(v) * aspect);
  return (radius * margin) / Math.sin(Math.min(v, h));
}

export function viewPosition(view: ViewId, radius: number, aspect: number, margin?: number): THREE.Vector3 {
  return new THREE.Vector3(...DIRECTION[view]).normalize().multiplyScalar(frameDistance(radius, aspect, margin));
}

/** The view as yaw and pitch (radians) around the model: what the viewer's controls turn. */
export function viewAngles(view: ViewId): { yaw: number; pitch: number } {
  const d = new THREE.Vector3(...DIRECTION[view]).normalize();
  return { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y) };
}

export interface Prepared {
  /** The model inside a group that centres it at the origin and scales its longest side to 2. */
  root: THREE.Group;
  /** Its bounding sphere's radius, after normalising. */
  radius: number;
  /** Half its height after normalising: where the floor goes (at -floor). */
  floor: number;
  /** Its size in its own units, before normalising. */
  size: [number, number, number];
  materials: { name: string; material: THREE.Material }[];
  meshes: THREE.Mesh[];
  triangles: number;
}

/** A material's name as Studio lists it: its own, or its place, made unique. */
function names(list: THREE.Material[]): string[] {
  const seen = new Map<string, number>();
  return list.map((m, i) => {
    const base = (m.name || `material-${i + 1}`).trim();
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

/** Normalises a loaded scene (in place, inside a new group) and lists what is in it. */
export function prepare(scene: THREE.Object3D): Prepared {
  const root = new THREE.Group();
  root.add(scene);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  const s = 2 / longest;
  scene.position.sub(center);
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  const mats: THREE.Material[] = [];
  let triangles = 0;
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const g = mesh.geometry;
    triangles += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (!mats.includes(m)) mats.push(m);
  });
  const n = names(mats);
  const scaled = size.clone().multiplyScalar(s);
  return {
    root, meshes, triangles: Math.round(triangles),
    radius: scaled.length() / 2, floor: scaled.y / 2,
    size: [size.x, size.y, size.z],
    materials: mats.map((material, i) => ({ name: n[i], material })),
  };
}

/* ---------- variants (KHR_materials_variants) ---------- */

type VariantMapping = { material: number; variants: number[] };
type GltfLike = { userData?: Record<string, unknown>; parser?: { getDependency: (type: 'material', i: number) => Promise<THREE.Material> } };

/** The model's own colourways, by name. */
export function variantsOf(gltf: GltfLike): string[] {
  const ext = (gltf.userData?.gltfExtensions as Record<string, { variants?: { name: string }[] }> | undefined)?.KHR_materials_variants;
  return ext?.variants?.map((v) => v.name) ?? [];
}

/** Puts on the model's variant `name` (null: the materials it came with). */
export async function selectVariant(gltf: GltfLike, root: THREE.Object3D, name: string | null): Promise<void> {
  const index = name === null ? -1 : variantsOf(gltf).indexOf(name);
  const jobs: Promise<void>[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mappings = (mesh.userData.gltfExtensions as Record<string, { mappings?: VariantMapping[] }> | undefined)?.KHR_materials_variants?.mappings;
    if (!mappings) return;
    mesh.userData.__original ??= mesh.material;
    const hit = index < 0 ? undefined : mappings.find((m) => m.variants.includes(index));
    if (!hit || !gltf.parser) {
      mesh.material = mesh.userData.__original;
      return;
    }
    jobs.push(gltf.parser.getDependency('material', hit.material).then((m) => { mesh.material = m; }));
  });
  await Promise.all(jobs);
}

/* ---------- painting parts ---------- */

export type Paint = Record<string, { color?: string; finish?: FinishId }>;

const loader = typeof window === 'undefined' ? null : new THREE.TextureLoader();
const detailMaps = new Map<string, THREE.Texture>();
function detail(url: string): THREE.Texture | null {
  if (!loader) return null;
  let t = detailMaps.get(url);
  if (!t) {
    t = loader.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    detailMaps.set(url, t);
  }
  return t;
}

/**
 * Paints parts of the model: each named material gets a colour (multiplied over its own texture, so the weave and
 * stitching stay) and a finish (how it takes the light). Parts it doesn't name go back to how they came. `base` is where
 * the kit's finish maps are served from.
 */
export function paint(prepared: Prepared, p: Paint | undefined, base = '/media/finishes'): void {
  for (const { name, material } of prepared.materials) {
    const want = p?.[name];
    for (const mesh of prepared.meshes) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((m, i) => {
        const orig = (m.userData.__paintOf as THREE.Material | undefined) ?? m;
        if (orig !== material) return;
        let next: THREE.Material = orig;
        if (want) {
          const src = orig as THREE.MeshStandardMaterial;
          const c = (src.isMeshStandardMaterial ? src : new THREE.MeshStandardMaterial()) as THREE.MeshStandardMaterial;
          const phys = new THREE.MeshPhysicalMaterial();
          // keep what made it look like itself: its textures and normals
          THREE.MeshStandardMaterial.prototype.copy.call(phys, c);
          phys.userData = { __paintOf: orig };
          if (want.color) phys.color.set(want.color);
          const f: Finish | null = want.finish ? FINISHES[want.finish] : null;
          if (f) {
            phys.roughness = f.roughness;
            phys.metalness = f.metalness;
            phys.roughnessMap = f.roughness < 0.3 ? null : phys.roughnessMap;
            phys.metalnessMap = f.metalness > 0.5 ? null : phys.metalnessMap;
            phys.clearcoat = f.clearcoat ?? 0;
            phys.clearcoatRoughness = f.clearcoatRoughness ?? 0.2;
            phys.sheen = f.sheen ?? 0;
            phys.sheenRoughness = f.sheenRoughness ?? 0.6;
            if (f.sheen && want.color) phys.sheenColor.set(want.color).lerp(new THREE.Color('#ffffff'), 0.35);
            phys.transmission = f.transmission ?? 0;
            if (f.transmission) { phys.thickness = 0.4; phys.ior = 1.45; }
            if (f.normal && !phys.normalMap) {
              const t = detail(`${base}/${want.finish}/normal.jpg`);
              if (t) { t.repeat.setScalar(f.repeat ?? 6); phys.normalMap = t; phys.normalScale.setScalar(f.normal); }
            }
          }
          next = phys;
        }
        if (Array.isArray(mesh.material)) {
          const arr = mesh.material.slice();
          arr[i] = next;
          mesh.material = arr;
        } else mesh.material = next;
      });
    }
  }
}

/* ---------- exploding ---------- */

/**
 * Each mesh's way out for an exploded view, in its parent's space: away from the middle of all the parts (not the
 * model's box, which a strap or a cable can drag to one side), farther for parts farther out, so each piece separates.
 */
export function explodeVectors(prepared: Prepared): { mesh: THREE.Mesh; home: THREE.Vector3; out: THREE.Vector3 }[] {
  const box = new THREE.Box3();
  prepared.root.updateMatrixWorld(true);
  const centres = prepared.meshes.map((m) => box.setFromObject(m).getCenter(new THREE.Vector3()));
  const mean = centres.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(Math.max(1, centres.length));
  const inv = new THREE.Matrix4();
  return prepared.meshes.map((mesh, i) => {
    const d = centres[i].clone().sub(mean);
    const len = d.length();
    // a part at the very middle rises; the rest go out, the outer ones farther
    if (len < 1e-3) d.set(0, 1, 0);
    d.normalize().multiplyScalar(0.45 + len * 1.3);
    inv.copy(mesh.parent!.matrixWorld).invert();
    const a = centres[i].clone().applyMatrix4(inv);
    const b = centres[i].clone().add(d).applyMatrix4(inv);
    return { mesh, home: mesh.position.clone(), out: b.sub(a) };
  });
}
