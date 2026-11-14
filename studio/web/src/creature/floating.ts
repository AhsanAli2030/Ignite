/**
 * What Bisque, Clinker and Gather share: a body, two floating hands and a face that is painted again every frame and worn
 * on the body. `floatingBody` turns those parts into a `CreatureBody`. A body that is built some other way does not use it.
 */
import * as THREE from 'three';
import type { BodyFrame, BodySize, CreatureBody } from './body';
import { TAU, clamp } from './math';

/** Kiln's ember ramp, cold to white-hot. */
const HEAT = ['#5c2810', '#a8431a', '#e0631a', '#ff8a1f', '#ffb020', '#fff3d1'].map((c) => new THREE.Color(c));
export const heatCol = (h: number, out: THREE.Color) => {
  const x = clamp(h, 0, 1) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(x));
  return out.copy(HEAT[i]).lerp(HEAT[i + 1], x - i);
};
export const css = (c: THREE.Color) => '#' + c.getHexString();

/** The face as the painters read it: the face part of a `BodyFrame`. */
export interface FaceState { open: number; look: [number, number]; arc: number; droop: number; mouth: number; wide: number; smile: number; heat: number }
export type FacePainter = (g: CanvasRenderingContext2D, f: FaceState, W: number, H: number) => void;

export const disc = (stops: [number, string][]) => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

const FW = 256, FH = 176;
/** A small canvas drawn again when the face changes and worn on the body. */
export function makeFace(draw: FacePainter) {
  const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH;
  const g = cv.getContext('2d')!, tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  let key = '';
  const state: FaceState = { open: 0, look: [0, 0], arc: 0, droop: 0, mouth: 0, wide: 0, smile: 0, heat: 0 };
  return {
    tex,
    /** Repaints only when something on the face moved (a held face costs no upload). */
    paint(f: BodyFrame) {
      const k = [f.open, f.look[0], f.look[1], f.arc, f.droop, f.mouth, f.mouthWide, f.smile, f.heat].map((v) => Math.round(v * 400)).join();
      if (k === key) return;
      key = k;
      state.open = f.open; state.look = f.look; state.arc = f.arc; state.droop = f.droop; state.mouth = f.mouth; state.wide = f.mouthWide; state.smile = f.smile; state.heat = f.heat;
      g.clearRect(0, 0, FW, FH); g.save(); draw(g, state, FW, FH); g.restore(); tex.needsUpdate = true;
    },
  };
}
export const faceMat = (tex: THREE.Texture) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
/** A piece of a sphere facing +z, with the canvas across it. */
export const patch = (r: number, w: number, top: number, h: number) => new THREE.SphereGeometry(r, 32, 24, Math.PI / 2 - w / 2, w, top, h);

export interface FloatingParts {
  /** The mesh of the body, middle at the origin. */
  body: THREE.Group;
  /** The two hands: [left, right]. */
  hands: [THREE.Object3D, THREE.Object3D];
  face: ReturnType<typeof makeFace>;
  size: BodySize;
  /** Its own idle life: how far (in half-heights) and how fast (Hz) it bobs, how much of the squash shows, and whether the hands stretch toward what they reach for. */
  motion: { bob: number; hz: number; squash: number; stretch?: boolean };
  /** The material answers to the heat (and anything that is its own: a lid, pebbles). */
  heat(heat: number, time: number, f: BodyFrame): void;
  /** For the light theme. */
  light?(light: boolean): void;
}

export function floatingBody(p: FloatingParts): CreatureBody {
  const object = new THREE.Group();
  object.add(p.body, p.hands[0], p.hands[1]);
  const u = p.size.height / 2, w = p.size.width / 2;
  return {
    object, size: p.size,
    setLight: p.light,
    draw(f) {
      const t = f.time, bob = Math.sin(t * p.motion.hz * TAU) * p.motion.bob * u * (1 - .7 * f.breathe);
      const sy = 1 + clamp(f.squash, -.5, .8) * .14 * (.35 + p.motion.squash) + Math.sin(t * (f.breathe > .5 ? 1.5 : 2.4)) * (.01 + .024 * f.breathe), sx = 1 / Math.sqrt(sy);
      p.body.scale.set(sx, sy, sx);
      p.body.position.y = f.lift + bob;
      p.body.rotation.set(f.pitch, 0, f.roll);
      object.rotation.y = f.turn;
      for (let i = 0; i < 2; i++) {
        const [x, y, z] = f.hands[i], side = i === 0 ? -1 : 1, hand = p.hands[i];
        hand.position.set(x, y + f.lift + bob * .6, z);
        hand.rotation.z = side * Math.atan2(y / u + .1, side * x / w) * .8;
        hand.scale.x = p.motion.stretch ? 1 + Math.max(0, side * x / w - 1.25) * 1.1 : 1;
      }
      p.face.paint(f);
      p.heat(f.heat, t, f);
    },
    dispose() {
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
      p.face.tex.dispose();
    },
  };
}
