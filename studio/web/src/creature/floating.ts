/**
 * What Bisque and Gather share: a body, two floating hands and a face that is painted again every frame and worn
 * on the body. `floatingBody` turns those parts into a `CreatureBody`. A body that is built some other way does not use it.
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type BodySize, type CreatureBody, type Heat, type OwnFrame, type Vec3 } from './body';
import { TAU, clamp, reduced } from './math';

/** A heat's ramp as colours, made once per `Heat` (`heatCol` runs every frame). */
const ramps = new WeakMap<Heat, THREE.Color[]>();
export const rampOf = (heat: Heat): THREE.Color[] => {
  let r = ramps.get(heat);
  if (!r) ramps.set(heat, r = heat.ramp.map((c) => new THREE.Color(c)));
  return r;
};
const KILN_RAMP = rampOf(KILN_HEAT);
/** The colour at `h` (0 cold to 1 white-hot) along the ramp, written into `out`. Kiln's ember ramp unless one is given. */
export const heatCol = (h: number, out: THREE.Color, ramp: THREE.Color[] = KILN_RAMP) => {
  const x = clamp(h, 0, 1) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(x));
  return out.copy(ramp[i]).lerp(ramp[i + 1], x - i);
};
export const css = (c: THREE.Color) => '#' + c.getHexString();

/** The face as the painters read it: the face part of a `BodyFrame`, and the character's own channels (`own`: read only what the face's key has in it). */
export interface FaceState { open: number; look: [number, number]; arc: number; droop: number; mouth: number; wide: number; smile: number; heat: number; lid: number; dim: number; own: OwnFrame }
export type FacePainter = (g: CanvasRenderingContext2D, f: FaceState, W: number, H: number) => void;

export const disc = (stops: [number, string][]) => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

/** The glow of a heat: bright in the middle, fading to nothing at the edge. */
export const glowDisc = (heat: Heat) => {
  const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };   // read off the hex: THREE.Color would convert it to linear
  return disc([[0, rgba(heat.glow[0], .9)], [.4, rgba(heat.glow[1], .32)], [1, rgba(heat.glow[1], 0)]]);
};

const FW = 256, FH = 176;
/**
 * A small canvas drawn again when the face changes and worn on the body. `extra`: what more of the frame the painter reads (its own channels, a
 * state it keeps), as a short string for the key, so a change to it repaints the face.
 */
export function makeFace(draw: FacePainter, extra?: (f: BodyFrame) => string) {
  const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH;
  const g = cv.getContext('2d')!, tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  let key = '';
  const state: FaceState = { open: 0, look: [0, 0], arc: 0, droop: 0, mouth: 0, wide: 0, smile: 0, heat: 0, lid: 0, dim: 0, own: {} };
  return {
    tex,
    /** Repaints only when something on the face moved (a held face costs no upload). */
    paint(f: BodyFrame) {
      const k = [f.open, f.look[0], f.look[1], f.arc, f.droop, f.mouth, f.mouthWide, f.smile, f.heat, f.lid, f.dim].map((v) => Math.round(v * 400)).join() + (extra ? `|${extra(f)}` : '');
      if (k === key) return;
      key = k;
      state.open = f.open; state.look = f.look; state.arc = f.arc; state.droop = f.droop; state.mouth = f.mouth; state.wide = f.mouthWide; state.smile = f.smile; state.heat = f.heat;
      state.lid = f.lid; state.dim = f.dim; state.own = f.own;
      g.clearRect(0, 0, FW, FH); g.save(); draw(g, state, FW, FH); g.restore(); tex.needsUpdate = true;
    },
  };
}
/** The body's meshes go in `inner`, shifted so the middle of the body's height is the origin it squashes and turns about. */
export const centred = (dy: number) => { const body = new THREE.Group(), inner = new THREE.Group(); inner.position.y = -dy; body.add(inner); return { body, inner }; };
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
  /** The colours it was made in, handed on as the body's `heat` so the stage draws the glow in them. (Not `heat`: that is the method below.) */
  colours?: Heat;
  /**
   * Its own idle life: how far (in half-heights) and how fast (Hz) it bobs, how much of the squash shows, and whether the hands stretch toward what
   * they reach for. `servo`: motor hands, which follow `BodyFrame.aim` on an under-damped spring per axis and stop dead within `hold` (contract-bisque §0).
   */
  motion: { bob: number; hz: number; squash: number; stretch?: boolean; servo?: { response: number; damping: number; hold: number } };
  /** Motor hands only: speed to give each hand's servo this frame ([left, right], px a second at `SERVO_PX`, y up): a recoil, a catch, a twitch. */
  kick?(f: BodyFrame): readonly [Vec3, Vec3] | undefined;
  /** Its own say in how it is placed this frame, before anything is placed: a sleep that stills the bob, a stretch that keeps its volume, a step aside. Change `d`; it is reused. */
  place?(d: Placing, f: BodyFrame): void;
  /**
   * The material answers to the heat (and anything that is its own: a lid, pebbles). Called after the body and the hands are placed; `d` is how they were
   * placed (read only): its `lights` take the bob out with `d.bob` (body.ts `CreatureBody.lights`).
   */
  heat(heat: number, time: number, f: BodyFrame, d: Readonly<Placing>): void;
  /** For the light theme. */
  light?(light: boolean): void;
}

/**
 * How the body is placed this frame, worked out from the frame and its `motion` before anything is placed (world units). Its height is scaled by
 * `(1 + squash + breath) * (1 + stretch)` and its width keeps the volume; the body is at `lift + bob` and the hands at `lift + .6 bob` over where
 * they are; all of it is `x` to the side.
 */
export interface Placing {
  /** The idle bob. */
  bob: number;
  /** The squash and stretch the frame asks for, as a fraction of the height. */
  squash: number;
  /** The breathing sway, as a fraction of the height. */
  breath: number;
  /** More height on top of those, as a fraction (0: none). */
  stretch: number;
  /** Up from where it hovers (`BodyFrame.lift`). */
  lift: number;
  /** To the viewer's right, body and hands together (0: none). */
  x: number;
}

/**
 * The servo hands run in px of a body drawn this many px a unit (the prototype's, where their numbers were set: contract-bisque §0), not in world units:
 * Kiln's spring stops itself within .05 of its target, which is invisible in px and 1.6 px in world units.
 */
export const SERVO_PX = 50;
/** A servo (contract-bisque §0): Kiln's spring, then snapped dead once it is within `hold` and slower than `hold` x 30 a second: the firm stop. */
export const servo = (s: KilnSpring, dt: number, hold: number) => {
  s.step(dt);
  if (Math.abs(s.value - s.target) < hold && Math.abs(s.velocity) < hold * 30) { s.value = s.target; s.velocity = 0; }
};

/**
 * A body made of `p`. Its `palms` are where the hands were drawn (`CreatureBody.palms`): read off the hands at the end of each draw, after everything
 * that moves them, and turned with the body.
 */
export function floatingBody(p: FloatingParts): CreatureBody {
  const object = new THREE.Group();
  object.add(p.body, p.hands[0], p.hands[1]);
  const u = p.size.height / 2, w = p.size.width / 2;
  const d: Placing = { bob: 0, squash: 0, breath: 0, stretch: 0, lift: 0, x: 0 };
  const palms: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
  // motor hands: a spring on each axis of each hand, made at the first draw (Kiln is on the page by then)
  const sv = p.motion.servo, springs: KilnSpring[] = [];
  return {
    object, size: p.size, heat: p.colours, palms,
    setLight: p.light,
    draw(f) {
      const t = f.time;
      d.bob = Math.sin(t * p.motion.hz * TAU) * p.motion.bob * u * (1 - .7 * f.breathe);
      d.squash = clamp(f.squash, -.5, .8) * .14 * (.35 + p.motion.squash);
      d.breath = Math.sin(t * (f.breathe > .5 ? 1.5 : 2.4)) * (.01 + .024 * f.breathe);
      d.stretch = 0; d.lift = f.lift; d.x = 0;
      p.place?.(d, f);
      const sy = (1 + d.squash + d.breath) * (1 + d.stretch), sx = 1 / Math.sqrt(sy), bob = d.bob;
      p.body.scale.set(sx, sy, sx);
      p.body.position.y = d.lift + bob;
      p.body.rotation.set(f.pitch, 0, f.roll);
      object.rotation.y = f.turn;
      object.position.x = d.x;
      const kick = sv && p.kick?.(f), rm = reduced();
      if (sv && !springs.length) for (let k = 0; k < 6; k++) springs.push(window.Kiln.motion.spring({ value: f.aim[k < 3 ? 0 : 1][k % 3] * SERVO_PX, response: sv.response, damping: sv.damping }));
      for (let i = 0; i < 2; i++) {
        const h = f.hands[i], side = i === 0 ? -1 : 1, hand = p.hands[i];
        let x = h[0], y = h[1], z = h[2];
        if (sv) {   // they follow the pose's own targets, not the driver's eased hands: that easing would take away the crisp start (map §4.5)
          for (let k = 0; k < 3; k++) {
            const sp = springs[i * 3 + k];
            sp.to(f.aim[i][k] * SERVO_PX, sv);
            if (kick) sp.velocity += kick[i][k];
            if (rm) sp.set(sp.target); else servo(sp, f.dt, sv.hold);   // reduced motion: simply there
          }
          x = springs[i * 3].value / SERVO_PX; y = springs[i * 3 + 1].value / SERVO_PX; z = springs[i * 3 + 2].value / SERVO_PX;
        }
        hand.position.set(x, y + d.lift + bob * .6, z);
        hand.rotation.z = side * Math.atan2(y / u + .1, side * x / w) * .8;
        hand.scale.x = p.motion.stretch ? 1 + Math.max(0, side * x / w - 1.25) * 1.1 : 1;
      }
      p.face.paint(f);
      p.heat(f.heat, t, f, d);
      const c = Math.cos(f.turn), s = Math.sin(f.turn);
      for (let i = 0; i < 2; i++) { const h = p.hands[i].position, at = palms[i]; at[0] = d.x + h.x * c + h.z * s; at[1] = h.y; at[2] = h.z * c - h.x * s; }
    },
    dispose() {
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!(o as THREE.Sprite).isSprite) m.geometry?.dispose();   // (every sprite shares one geometry: the stage's halo uses it too)
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
      p.face.tex.dispose();
    },
  };
}
