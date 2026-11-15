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
  /** Puts a look on the model and keeps it, so the parts and the turn are drawn in it (nothing: its own colours). */
  async wear(look: { variant?: string; paint?: Paint } | null, base = '') {
    await selectVariant(gltf, prep.root, look?.variant ?? null);
    paint(prep, look?.paint, base);
    await new Promise((r) => setTimeout(r, look?.paint ? 600 : 0));
    return true;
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
  /**
   * The model as parts, for a parallax page that takes it apart without WebGL: each part rendered alone, from one
   * camera, on nothing, so laid over each other they are the whole again. With each, where it goes when the model comes
   * apart (on the picture, and towards or away from the camera), how near it is, and a point on it for a leader line.
   */
  parts(size = 1200, view: ViewId = 'three-quarter', max = 8) {
    return renderParts(size, view, max);
  },
  /** A full turn of the model, `frames` stills, each a webp on nothing: for a turn scrubbed by the scroll. */
  turn(frames = 48, size = 900, pitch = 0.32) {
    const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
    const d = viewPosition('front', prep.radius, 1);
    const dist = d.length();
    cam.position.set(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist);
    cam.lookAt(0, 0, 0);
    renderer.setSize(size, size, false);
    const shots: HTMLCanvasElement[] = [];
    const start = prep.root.rotation.y;
    // every frame cropped to the same box: the space the object sweeps through over the whole turn, so a long thing
    // (a shoe) fills the frame instead of floating in the margin its bounding sphere leaves
    let x0 = size, y0 = size, x1 = 0, y1 = 0;
    for (let i = 0; i < frames; i++) {
      // starts at three-quarter, as the poster shows it
      prep.root.rotation.y = start - Math.PI / 4 + (i / frames) * Math.PI * 2;
      prep.root.updateMatrixWorld(true);
      renderer.render(scene, cam);
      const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const g = c.getContext('2d')!;
      g.drawImage(renderer.domElement, 0, 0);
      const px = g.getImageData(0, 0, size, size).data;
      for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
        if (px[(y * size + x) * 4 + 3] < 16) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      shots.push(c);
    }
    prep.root.rotation.y = start;
    prep.root.updateMatrixWorld(true);
    const pad = Math.round(size * 0.03);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(size - 1, x1 + pad); y1 = Math.min(size - 1, y1 + pad);
    const w = Math.max(1, x1 - x0 + 1), h = Math.max(1, y1 - y0 + 1);
    return shots.map((c) => {
      const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
      out.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, w, h);
      return out.toDataURL('image/webp', 0.86);
    });
  },
};

/**
 * A model built as one or two meshes is often still made of separate pieces (knobs, a grille, a handle): each mesh
 * split into its connected pieces, as meshes of their own beside it (the original hidden). Seams where a piece's
 * vertices are only duplicated, not shared, are joined by position. Undone by `unsplit`.
 */
function splitIslands(): { pieces: THREE.Mesh[]; unsplit: () => void } {
  const made: THREE.Mesh[] = [];
  const hidden: THREE.Mesh[] = [];
  for (const mesh of prep.meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    if (!pos) continue;
    const index = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    // vertices at the same place are one vertex
    const key = new Map<string, number>();
    const canon = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
      const at = key.get(k);
      if (at === undefined) { key.set(k, i); canon[i] = i; } else canon[i] = at;
    }
    const parent = Int32Array.from({ length: pos.count }, (_, i) => i);
    const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    for (let t = 0; t < index.length; t += 3) {
      const a = find(canon[index[t]]), b = find(canon[index[t + 1]]), c = find(canon[index[t + 2]]);
      if (a !== b) parent[a] = b;
      if (find(b) !== find(c)) parent[find(b)] = find(c);
    }
    const tris = new Map<number, number[]>();
    for (let t = 0; t < index.length; t += 3) {
      const r = find(canon[index[t]]);
      let list = tris.get(r);
      if (!list) { list = []; tris.set(r, list); }
      list.push(index[t], index[t + 1], index[t + 2]);
    }
    if (tris.size < 2) continue;
    for (const list of tris.values()) {
      const part = new THREE.Mesh(g.clone(), mesh.material);
      part.geometry.setIndex(list);
      part.geometry.clearGroups();
      // its own bounds, from its own triangles (the shared position buffer holds the whole mesh's)
      const bb = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const i of list) bb.expandByPoint(v.fromBufferAttribute(pos, i));
      part.geometry.boundingBox = bb;
      part.geometry.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
      part.name = mesh.name;
      mesh.parent!.add(part);
      part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale);
      made.push(part);
    }
    mesh.visible = false;
    hidden.push(mesh);
  }
  prep.root.updateMatrixWorld(true);
  return {
    pieces: made,
    unsplit: () => { for (const m of made) { m.removeFromParent(); m.geometry.dispose(); } for (const m of hidden) m.visible = true; },
  };
}

/** Each piece's way out: away from the middle of all the pieces, farther for pieces farther out (as core.ts explodeVectors). */
function waysOut(meshes: THREE.Mesh[]): Map<THREE.Mesh, THREE.Vector3> {
  const box = new THREE.Box3();
  const centres = meshes.map((m) => box.setFromObject(m).getCenter(new THREE.Vector3()));
  const mean = centres.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(Math.max(1, centres.length));
  return new Map(meshes.map((m, i) => {
    const d = centres[i].clone().sub(mean);
    const len = d.length();
    if (len < 1e-3) d.set(0, 1, 0);
    return [m, d.normalize().multiplyScalar(0.45 + len * 1.3)];
  }));
}

/** Groups the meshes into at most `max` parts: each mesh alone when there are few, else close ones together. */
function groupParts(max: number, meshes: THREE.Mesh[] = prep.meshes): THREE.Mesh[][] {
  const box = new THREE.Box3();
  const items = meshes.map((mesh) => {
    box.setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3()).length();
    return { mesh, centre: box.getCenter(new THREE.Vector3()), size };
  });
  // a crumb (a screw, a decal) rides with the part nearest it rather than flying off on its own
  const big = Math.max(...items.map((i) => i.size), 1e-6);
  const main = items.filter((i) => i.size > big * 0.08);
  const crumbs = items.filter((i) => i.size <= big * 0.08);
  let groups = main.map((i) => ({ centre: i.centre.clone(), members: [i] }));
  // too many: merge the two closest groups until there are `max`
  while (groups.length > max) {
    let best = [0, 1], dist = Infinity;
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      const d = groups[a].centre.distanceTo(groups[b].centre);
      if (d < dist) { dist = d; best = [a, b]; }
    }
    const [a, b] = best;
    const members = [...groups[a].members, ...groups[b].members];
    const centre = members.reduce((s, m) => s.add(m.centre), new THREE.Vector3()).divideScalar(members.length);
    groups = groups.filter((_, i) => i !== a && i !== b).concat({ centre, members });
  }
  for (const c of crumbs) {
    let at = 0, dist = Infinity;
    groups.forEach((g, i) => { const d = g.centre.distanceTo(c.centre); if (d < dist) { dist = d; at = i; } });
    if (groups[at]) groups[at].members.push(c);
    else groups.push({ centre: c.centre.clone(), members: [c] });
  }
  return groups.map((g) => g.members.map((m) => m.mesh));
}

function renderParts(size: number, view: ViewId, max: number) {
  const cam = camera(view, size);
  renderer.setSize(size, size, false);
  // too few meshes to come apart: their own separate pieces, if they have them
  const split = prep.meshes.length < 3 ? splitIslands() : null;
  const all = split && split.pieces.length >= 3 ? [...prep.meshes.filter((m) => m.visible), ...split.pieces] : prep.meshes;
  if (split && split.pieces.length < 3) split.unsplit();
  const groups = groupParts(max, all);
  const ways = waysOut(all);
  const whole = (() => { renderer.render(scene, cam); return renderer.domElement.toDataURL('image/webp', 0.9); })();
  const box = new THREE.Box3();
  const toScreen = (p: THREE.Vector3) => { const v = p.clone().project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2] as const; };
  const camDir = new THREE.Vector3();
  cam.getWorldDirection(camDir);
  const parts = groups.map((meshes) => {
    for (const m of all) m.visible = meshes.includes(m);
    renderer.render(scene, cam);
    // only the part's own pixels: its box on the frame, cropped
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = c.getContext('2d')!;
    g.drawImage(renderer.domElement, 0, 0);
    const px = g.getImageData(0, 0, size, size).data;
    let x0 = size, y0 = size, x1 = -1, y1 = -1, sx = 0, sy = 0, cnt = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (px[(y * size + x) * 4 + 3] < 24) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sx += x; sy += y; cnt++;
    }
    if (!cnt) return null;
    // the leader line starts on the part itself: its opaque pixel nearest its middle
    const mx = sx / cnt, my = sy / cnt;
    let ax = mx, ay = my, best = Infinity;
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
      if (px[(y * size + x) * 4 + 3] < 200) continue;
      const d = (x - mx) ** 2 + (y - my) ** 2;
      if (d < best) { best = d; ax = x; ay = y; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const crop = Object.assign(document.createElement('canvas'), { width: w, height: h });
    crop.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, w, h);
    // where it goes: the mean of its meshes' ways out, seen from the camera
    const centre = new THREE.Vector3(), out = new THREE.Vector3();
    for (const m of meshes) {
      centre.add(box.setFromObject(m).getCenter(new THREE.Vector3()));
      const v = ways.get(m);
      if (v) out.add(v);
    }
    centre.divideScalar(meshes.length);
    out.divideScalar(meshes.length);
    const [cx, cy] = toScreen(centre);
    const [ox, oy] = toScreen(centre.clone().add(out));
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return {
      image: crop.toDataURL('image/webp', 0.9),
      meshes: meshes.map((m) => m.name || ''),
      materials: [...new Set(meshes.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.name)))],
      box: [r(x0 / size), r(y0 / size), r(w / size), r(h / size)],
      anchor: [r(ax / size), r(ay / size)],
      // on the frame (fractions of it), and towards the camera (fractions of the model's radius)
      out: [r(ox - cx), r(oy - cy), r(-out.dot(camDir) / prep.radius)],
      // how near the camera its middle is: what draws it over the others
      near: r(-centre.clone().sub(cam.position).dot(camDir)),
    };
  }).filter((p): p is NonNullable<typeof p> => !!p);
  for (const m of all) m.visible = true;
  if (split && split.pieces.length >= 3) split.unsplit();
  // farthest first: the order they are laid over each other
  parts.sort((a, b) => b.near - a.near);
  return { whole, parts };
}

(window as unknown as { studio: typeof studio }).studio = studio;
document.title = 'ready';
