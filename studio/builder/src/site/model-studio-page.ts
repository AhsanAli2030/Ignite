/**
 * The model studio's page (runs in headless Chrome, bundled by model-studio.ts): loads one GLB with the kit's own
 * three.js and core (studio/sitekit/src/kit/webgl/product/core.ts), and renders it the way the site will frame it.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FOV, VIEWS, paint, prepare, selectVariant, variantsOf, viewPosition, type Paint, type Prepared, type ViewId } from '../../../sitekit/src/kit/webgl/product/core';

let renderer: THREE.WebGLRenderer;
let scene: THREE.Scene;
let gltf: GLTF;
let prep: Prepared;

function setup(size: number) {
  renderer?.dispose();
  const canvas = document.createElement('canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight('#ffffff', 1.2);
  key.position.set(3, 5, 4);
  scene.add(key, new THREE.AmbientLight('#ffffff', 0.25));
}

function camera(view: ViewId, size: number) {
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  cam.position.copy(viewPosition(view, prep.radius, 1));
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  void size;
  return cam;
}

function shot(view: ViewId, size: number, type = 'image/webp'): string {
  renderer.setSize(size, size, false);
  renderer.render(scene, camera(view, size));
  return renderer.domElement.toDataURL(type, 0.9);
}

async function img(src: string): Promise<HTMLImageElement> {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
}

/** A render with a labelled grid over it: tenths across and down, for placing hotspots by eye. */
async function gridded(src: string, size: number): Promise<string> {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f4f2';
  g.fillRect(0, 0, size, size);
  g.drawImage(await img(src), 0, 0, size, size);
  g.lineWidth = 1;
  g.font = `${Math.round(size / 48)}px sans-serif`;
  for (let k = 1; k < 10; k++) {
    const at = (k / 10) * size;
    g.strokeStyle = k === 5 ? 'rgba(220,40,40,.55)' : 'rgba(40,90,220,.35)';
    g.beginPath(); g.moveTo(at, 0); g.lineTo(at, size); g.moveTo(0, at); g.lineTo(size, at); g.stroke();
    g.fillStyle = 'rgba(20,40,120,.9)';
    g.fillText(`.${k}`, at + 3, size / 48 + 2);
    g.fillText(`.${k}`, 3, at - 3);
  }
  return c.toDataURL('image/webp', 0.88);
}

/** Numbered dots where hotspots sit, on a render from `view`, the way the site would show them. */
async function dotted(view: ViewId, size: number, points: { n: number; point: [number, number, number] }[]): Promise<string> {
  const src = shot(view, size);
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f4f2';
  g.fillRect(0, 0, size, size);
  g.drawImage(await img(src), 0, 0, size, size);
  const cam = camera(view, size);
  for (const p of points) {
    const v = new THREE.Vector3(...p.point).project(cam);
    const x = ((v.x + 1) / 2) * size;
    const y = ((1 - v.y) / 2) * size;
    g.fillStyle = '#e11d48';
    g.beginPath(); g.arc(x, y, size / 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.font = `bold ${Math.round(size / 36)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(p.n), x, y + 1);
  }
  return c.toDataURL('image/webp', 0.88);
}

const studio = {
  async load(url: string, size = 1024) {
    setup(size);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    gltf = await loader.loadAsync(url);
    prep = prepare(gltf.scene);
    scene.add(prep.root);
    return {
      materials: prep.materials.map((m) => m.name), meshes: prep.meshes.length, triangles: prep.triangles,
      variants: variantsOf(gltf), size: prep.size, radius: prep.radius,
    };
  },
  /** Every view (webp) and the poster (png, three-quarter). */
  views(size = 1024) {
    const out: Record<string, string> = {};
    for (const v of VIEWS) out[v] = shot(v, size);
    out.poster = shot('three-quarter', size, 'image/png');
    return out;
  },
  async grids(size = 768) {
    const out: Record<string, string> = {};
    for (const v of VIEWS) out[v] = await gridded(shot(v, size), size);
    return out;
  },
  /** Each material lit in red in turn, the rest grey: which part is which. */
  masks(size = 384, view: ViewId = 'three-quarter') {
    const saved = prep.meshes.map((m) => m.material);
    const red = new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.6 });
    const grey = new THREE.MeshStandardMaterial({ color: '#b9b9b4', roughness: 0.8 });
    const out = prep.materials.slice(0, 16).map(({ name, material }) => {
      prep.meshes.forEach((mesh, i) => {
        const orig = saved[i];
        mesh.material = Array.isArray(orig) ? orig.map((m) => (m === material ? red : grey)) : orig === material ? red : grey;
      });
      return { name, image: shot(view, size) };
    });
    prep.meshes.forEach((mesh, i) => { mesh.material = saved[i]; });
    return out;
  },
  /** The model in each of its own variants. */
  async variants(size = 384) {
    const out: { name: string; image: string }[] = [];
    for (const name of variantsOf(gltf)) {
      await selectVariant(gltf, prep.root, name);
      out.push({ name, image: shot('three-quarter', size) });
    }
    await selectVariant(gltf, prep.root, null);
    return out;
  },
  /** One look, as the site will paint it. */
  async look(look: { variant?: string; paint?: Paint }, size = 384, base = '') {
    await selectVariant(gltf, prep.root, look.variant ?? null);
    paint(prep, look.paint, base);
    // the finish maps load on their own: give them a moment
    await new Promise((r) => setTimeout(r, look.paint ? 600 : 0));
    const image = shot('three-quarter', size);
    paint(prep, undefined);
    await selectVariant(gltf, prep.root, null);
    return image;
  },
  /** Points picked on a view's render (0 to 1 across and down) as points on the surface, or null where it misses. */
  resolve(points: { view: ViewId; x: number; y: number }[]) {
    const ray = new THREE.Raycaster();
    // a thin part (a strap, a leg) is easy to just miss by eye: the nearest hit within a few hundredths counts
    const tries: [number, number][] = [[0, 0]];
    for (const r of [0.008, 0.016, 0.026, 0.038]) for (let k = 0; k < 12; k++) tries.push([Math.cos((k / 12) * Math.PI * 2) * r, Math.sin((k / 12) * Math.PI * 2) * r]);
    return points.map((p) => {
      const cam = camera(p.view, 1);
      let hit: THREE.Intersection | undefined;
      for (const [dx, dy] of tries) {
        ray.setFromCamera(new THREE.Vector2((p.x + dx) * 2 - 1, 1 - (p.y + dy) * 2), cam);
        hit = ray.intersectObject(prep.root, true)[0];
        if (hit) break;
      }
      if (!hit) return null;
      const n = (hit.face?.normal ?? new THREE.Vector3(0, 1, 0)).clone().transformDirection(hit.object.matrixWorld).normalize();
      const round = (v: THREE.Vector3) => [v.x, v.y, v.z].map((x) => Math.round(x * 1e4) / 1e4) as [number, number, number];
      return { point: round(hit.point), normal: round(n) };
    });
  },
  async dots(view: ViewId, points: { n: number; point: [number, number, number] }[], size = 640) {
    return dotted(view, size, points);
  },
};

(window as unknown as { studio: typeof studio }).studio = studio;
document.title = 'ready';
