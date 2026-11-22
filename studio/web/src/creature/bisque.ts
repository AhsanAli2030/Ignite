/**
 * Bisque: fired clay, dipped in glaze. Ported from design/kiln/prototypes/creature.html, made with `floatingBody`. A little android since
 * design/kiln/prototypes/characters/bisque.js (design §4.5, contract-bisque §2): motor hands, the lid as a head that turns, tips and opens like a
 * hatch over a mouth, the knob as an antenna light with a lens, and eyes that go to a thin line, dim and scan open. Its ways
 * (components/studio/characters/bisque-ways.ts) say how each moves, in `BodyFrame.head` and `own.bisque`; with none it is the jar it always was.
 * Its `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (31 of its 76 px).
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type CreatureBody, type Heat, type Vec3 } from './body';
import { centred, css, disc, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, hash } from './math';
import { BODY_PX } from './place';

/** Bisque's own channels, from its ways to its body: written every frame by bisque-ways.ts, read here. */
export interface BisqueFrame {
  /** The hatch: how far the lid is lifted off its seat (world units) and tipped back on its hinge (radians). */
  lift: number; hinge: number;
  /** Radians the lid is knocked off level, sideways (the recalibration). */
  tilt: number;
  /** The knob: its colour along the heat's ramp (0 to 1), and how far it is pushed down (world units, negative). */
  hue: number; dip: number;
  /** Each hand's wrist turn (radians) and flex (a fraction longer along the hand, its volume kept): [left, right]. */
  wrist: [number, number]; flex: [number, number];
  /** The eyes: a bar when narrow or shut (0 or 1), and the boot's scan across them (0 to 1; -1: none). */
  flat: number; sweep: number;
  /** Asleep it settles lower and bows (0 to 1); a dream brightens its eyes for a moment (0 to 1). */
  sink: number; dream: number;
  /** All of it knocked sideways (world units): a recoil, a glitch. */
  x: number;
  /** Speed for each hand's servo this frame ([left, right], px a second at `SERVO_PX`, y up): a recoil, a catch, a twitch. */
  kick: [Vec3, Vec3];
  /** A hand presses what it stands on this frame: the hand's side (-1, 1; 0 for none) and how it hits (px a second, y down). */
  press: number; pressV: [number, number];
  /** The polish's glint running across the glaze: how far along (0 to 1; -1: none) and which way (-1, 1). */
  glint: number; glintDir: number;
}
declare module './body' { interface OwnFrame { bisque?: BisqueFrame } }

const _a = new THREE.Color(), _v = new THREE.Vector3();
/** Its size box (world units): its ways pose its hands in halves of it, as drive.ts does. */
export const BISQUE_SIZE = { width: 2.05, height: 2.3, peek: .93 };
/** Its px per world unit on the page at size 1: a light's height over the page is given in world units by it. */
const PX = BODY_PX / BISQUE_SIZE.height;
/** What it stands on is this far under its middle (world units: stage.ts hovers a body .2 of its height over its edge). Its ways reach down to it. */
export const GROUND = 1.61;
/** The host lights by `power * (45 / z)^2`: this is the power for the brightness wanted at z px (contract-bisque §6). */
const IZ = (z: number) => (z / 45) * (z / 45);

let speckle: THREE.CanvasTexture | null = null, lens: THREE.CanvasTexture | null = null, soft: THREE.CanvasTexture | null = null;
const SPECKLE = () => {
  if (speckle) return speckle;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#f6f1e8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(70,52,38,${.12 + hash(i) * .34})`; g.beginPath(); g.arc(hash(i + .3) * 256, hash(i + .7) * 256, .5 + hash(i + .9) * 1.3, 0, TAU); g.fill(); }
  speckle = new THREE.CanvasTexture(c); speckle.colorSpace = THREE.SRGBColorSpace; speckle.wrapS = speckle.wrapT = THREE.RepeatWrapping; speckle.repeat.set(3, 2);
  return speckle;
};
/** The knob's glow map: all of it glows a little, and the lens on its front (u .25 is the sphere's +z) shows where the head faces (contract-bisque §1.1, §2.3). */
const LENS = () => {
  if (lens) return lens;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(34,34,34)'; g.fillRect(0, 0, 128, 64);
  const r = g.createRadialGradient(32, 33, 0, 32, 33, 17); r.addColorStop(0, '#fff'); r.addColorStop(.5, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 64);
  return (lens = new THREE.CanvasTexture(c));
};
const SOFT = () => (soft ??= disc([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]));
const sprite = () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  s.renderOrder = 5; s.visible = false; return s;
};

/** Both eyes, `eh` tall. `flat`: a narrow or shut eye stays a bar, a little wider as it narrows (contract-bisque §2.4). */
function eyes(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, cx: number, cy: number, ew: number, eh: number, flat: boolean) {
  for (let s = -1; s <= 1; s += 2) {
    const x = cx + s * W * .17;
    if (f.arc > .5) { g.lineWidth = ew * .62; g.beginPath(); g.arc(x, cy + H * .06, W * .062, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
    else if (flat) {
      const hh = Math.max(eh, H * .028), ww = ew * (1 + .3 * clamp(1 - eh / (H * .2), 0, 1));
      g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ww / 2, -hh / 2, ww, hh, hh / 2); g.fill(); g.restore();
    } else if (f.arc < -.5 || eh < H * .035) { g.lineWidth = ew * .5; g.beginPath(); g.arc(x, cy - H * .05, W * .062, Math.PI * .15, Math.PI * .85); g.stroke(); }
    else { g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ew / 2, -eh / 2, ew, eh, ew / 2); g.fill(); g.restore(); }
  }
}
function drawBisque(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const o = f.own.bisque, heat = clamp(f.heat + (o?.dream ?? 0) * .35, 0, 1), col = css(heatCol(.3 + heat * .7, _a, ramp));   // a dream brightens the eye line
  g.fillStyle = g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 8 + heat * 18; g.lineCap = 'round';
  if (f.dim > 0) g.globalAlpha = 1 - .55 * f.dim;
  const cx = W / 2 + f.look[0] * W * .05, cy = H * .42 - f.look[1] * H * .07, ew = W * .092, eh = H * .36 * clamp(f.open, 0, 1.25);
  const sweep = o?.sweep ?? -1;
  if (sweep >= 0 && sweep < 1) {   // the boot: a scan line crosses the face, the eyes bars on one side of it and open on the other
    const x0 = cx - W * .17 - ew, x1 = cx + W * .17 + ew, sx = x0 + (x1 - x0) * sweep;
    g.save(); g.beginPath(); g.rect(sx, 0, W, H); g.clip(); eyes(g, f, W, H, cx, cy, ew, 0, true); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, sx, H); g.clip(); eyes(g, f, W, H, cx, cy, ew, eh, true); g.restore();
    g.fillRect(sx - 1.2, cy - H * .2, 2.4, H * .4);
  } else eyes(g, f, W, H, cx, cy, ew, eh, !!o?.flat);
  const my = H * .76 - f.look[1] * H * .04, mw = W * (.055 + .035 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.02 + .24 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .036; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .1, cx + mw, my); g.stroke(); }
  else { g.beginPath(); g.roundRect(cx - mw, my - mh * .35, mw * 2, mh, Math.min(mw, mh / 2)); g.fill(); }
}
/** What the face reads beyond the frame's face fields, for its repaint key. */
const faceKey = (f: BodyFrame) => { const o = f.own.bisque; return o ? `${o.flat},${Math.round(o.sweep * 400)},${Math.round(o.dream * 400)}` : ''; };

export function bisque(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(.07), shell = new THREE.Group(); shell.scale.set(1, 1.06, .97); inner.add(shell);
  const clay = new THREE.MeshStandardMaterial({ color: 0xdcd4c6, roughness: .86, map: SPECKLE() });
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x1c1c20, roughness: .34, clearcoat: 1, clearcoatRoughness: .1 });
  // the clay is open under the lid, with a wall and a dark floor inside (contract-bisque §2.2): closed, the lid covers it and it is the jar it always was
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48, 0, TAU, .37, Math.PI - .37), clay));
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(.996, 48, 6, 0, TAU, .37, .16), new THREE.MeshStandardMaterial({ color: 0x2b2731, roughness: .9, side: THREE.BackSide })));
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x0a090d, toneMapped: false });
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(.48, 40), mouthMat); mouth.rotation.x = -Math.PI / 2; mouth.position.y = .87; shell.add(mouth);
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 32, 0, TAU, .42, 1.08), glaze));   // the dip: from the lid's seam down to the heat line
  // the lid: turned about its own axis (the head), tipped toward what it looks at on its near rim (its far edge lifts), hinged at its back (the hatch), lifted
  const RIM = Math.sin(.37) * 1.008, SEAT = Math.cos(.37) * 1.008;
  const lidYaw = new THREE.Group(), lidLean = new THREE.Group(), lidHinge = new THREE.Group(), lid = new THREE.Group();
  lidYaw.position.y = SEAT; lidLean.position.z = RIM; lidHinge.position.z = -2 * RIM; lid.position.set(0, -SEAT, RIM);
  shell.add(lidYaw); lidYaw.add(lidLean); lidLean.add(lidHinge); lidHinge.add(lid);
  lid.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 16, 0, TAU, 0, .37), glaze));
  const under = new THREE.Mesh(new THREE.CircleGeometry(RIM - .004, 40), clay); under.rotation.x = Math.PI / 2; under.position.y = SEAT - .003; lid.add(under);
  // the knob is the antenna light: clay with a lens on its front, dark when off (then it is the knob it always was)
  const knobMat = clay.clone(); knobMat.emissive.setRGB(0, 0, 0); knobMat.emissiveMap = LENS(); knobMat.emissiveIntensity = 0;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), knobMat); knob.position.y = 1.09; knob.scale.y = .8; lid.add(knob);
  const lineMat = new THREE.MeshBasicMaterial({ color: ramp[0], toneMapped: false });
  const line = new THREE.Mesh(new THREE.TorusGeometry(Math.sin(1.5) * 1.008 + .004, .017, 10, 96), lineMat); line.rotation.x = Math.PI / 2; line.position.y = Math.cos(1.5) * 1.008; shell.add(line);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.4, .46, .14, 48), new THREE.MeshStandardMaterial({ color: 0xb7ad9c, roughness: .9 })); foot.position.y = -1; shell.add(foot);
  const face = makeFace((g, f, W, H) => drawBisque(g, f, W, H, ramp), faceKey); shell.add(new THREE.Mesh(patch(1.016, 1.42, .68, .84), faceMat(face.tex)));
  const hand = (flip: number) => {
    const g = new THREE.Group(), m = new THREE.Group(); m.scale.set(flip * 1.3, .92, 1); m.add(new THREE.Mesh(new THREE.SphereGeometry(.2, 24, 16), clay));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.203, 24, 12, 0, TAU, 0, 1.05), glaze); tip.rotation.z = -Math.PI / 2; m.add(tip); g.add(m); return g;
  };
  const hands: [THREE.Group, THREE.Group] = [hand(-1), hand(1)];
  const glow = sprite(), glint = sprite(); glint.scale.set(11 / 50, 34 / 50, 1);   // the glint: an 11 x 34 px streak in the prototype's px (contract-bisque §9.3)

  // what it gives the page, worked out after each draw: as drawn, its lights and a press on its perch; as placed, its antenna's tip and its mouth
  const top: Vec3 = [0, 0, 0], at: Vec3 = [0, 0, 0];
  const knobLt = { at: [0, 0, 0] as Vec3, power: 0, color: css(heatCol(.75, _a, ramp)) };
  const eyeLt = { at: [0, 0, 56 / PX] as Vec3, power: 0, color: css(heatCol(.62, _a, ramp)) };
  const glintLt = { at: [0, 0, 0] as Vec3, power: 0, color: heat.spark };
  const lights = [knobLt, eyeLt, glintLt];
  const knock = { at: [0, -GROUND, 0] as Vec3, v: [0, 0] as [number, number], mass: 1.2 };
  let pressed = false;
  /** `_v`, a point in the object's own frame, as drawn: turned and stepped aside with the object, from the middle of the body at rest. */
  const drawn = (out: Vec3) => { const o = b.object, c = Math.cos(o.rotation.y), s = Math.sin(o.rotation.y); out[0] = o.position.x + _v.x * c + _v.z * s; out[1] = _v.y; out[2] = _v.z * c - _v.x * s; return out; };
  /** A point of `part` in the object's own frame, into `_v`. */
  const local = (part: THREE.Object3D, x: number, y: number, z: number) => b.object.worldToLocal(part.localToWorld(_v.set(x, y, z)));

  const u = BISQUE_SIZE.height / 2;
  const b = floatingBody({
    body, face, colours: heat, hands, size: BISQUE_SIZE,
    // motor hands: an under-damped short spring, about 6% over, snapped dead within .45 px (contract-bisque §2.1)
    motion: { bob: .045, hz: .42, squash: .3, servo: { response: .14, damping: .66, hold: .45 } },
    kick: (f) => f.own.bisque?.kick,
    place(d, f) {   // asleep it settles lower, a little shorter, and nearly stops bobbing; a recoil or a glitch knocks all of it aside (contract-bisque §2.5)
      const o = f.own.bisque;
      if (!o) return;
      d.lift -= o.sink * .14 * u; d.stretch = (1 + d.stretch) * (1 - .045 * o.sink) - 1; d.bob *= 1 - .85 * o.sink; d.x += o.x;
    },
    heat(h, t, f, d) {
      const o = f.own.bisque, hd = f.head;
      heatCol(.06 + h * .86, lineMat.color, ramp);
      // the lid: its own heading over the body, knocked off level about the rim opposite the side that lifts, tipped, opened on its hinge, lifted, popped by
      // a hop. A crisp android: no rattle at work and no breathing lift (contract-bisque §1.8)
      const lt = o?.tilt ?? 0, ltx = -Math.sign(lt) * RIM * (1 - Math.cos(lt));
      lidYaw.rotation.set(0, hd.turn, lt);
      lidYaw.position.set(ltx * Math.cos(hd.turn), SEAT + RIM * Math.abs(Math.sin(lt)), -ltx * Math.sin(hd.turn));
      lidLean.rotation.x = Math.max(0, hd.lean);
      lidHinge.rotation.x = -((o?.hinge ?? 0) + Math.max(0, -hd.lean));
      lid.position.y = -SEAT + (o?.lift ?? 0) + f.hop * .2;
      knob.position.y = 1.09 + (o?.dip ?? 0) * .5;
      mouthMat.color.setRGB(.04, .035, .05).lerp(heatCol(.5, _a, ramp), clamp(hd.hatch, 0, 1) * .55);   // the mouth glows in the heat while the hatch is open
      // the wrists and the flex: a servo test (contract-bisque §2.1)
      for (let i = 0; i < 2; i++) {
        const fx = 1 + (o?.flex[i] ?? 0), q = 1 / Math.sqrt(fx);
        hands[i].rotation.z += o?.wrist[i] ?? 0; hands[i].scale.set(fx, q, q);
      }
      b.object.updateWorldMatrix(true, true);
      // the antenna light: its lens, its glow and the light it casts (contract-bisque §2.3, §6)
      const lvl = hd.light;
      heatCol(o?.hue ?? .62, _a, ramp); knobMat.emissive.copy(_a); knobMat.emissiveIntensity = lvl * 2.4;
      local(knob, 0, 0, 0); glow.position.copy(_v); glow.visible = lvl > .004;
      glow.material.color.copy(_a); glow.material.opacity = lvl * .7; glow.scale.setScalar((14 + 30 * lvl) / 50);
      drawn(knobLt.at); knobLt.at[1] -= d.bob; knobLt.at[2] = 46 / PX; knobLt.power = lvl * .9 * IZ(46);   // (its lights keep to the perch: the bob is not in them, body.ts `lights`)
      local(knob, 0, .14, 0); drawn(top); top[1] -= f.lift;
      local(shell, 0, .9, 0); drawn(at); at[1] -= f.lift;
      // the eyes light what is near them: faint at rest, up while it thinks, dipped by a blink, a flick in a dream (contract-bisque §2.4)
      const fh = clamp(h + (o?.dream ?? 0) * .35, 0, 1), open = (f.open + (o?.flat ? .12 : 0)) / .9;
      eyeLt.at[0] = b.object.position.x + f.look[0] * 6 / 50; eyeLt.at[1] = body.position.y - d.bob + (4 - f.look[1] * 3) / 50;
      eyeLt.power = ((.1 + .6 * fh) * clamp(open, 0, 1.2) + (o?.dream ?? 0) * .3) * IZ(56);
      // the polish's glint: once across the glaze, a streak that leans with its way (contract-bisque §9.3)
      const gt = o?.glint ?? -1;
      glint.visible = gt >= 0;
      if (o && gt >= 0) {
        const a = Math.sin(Math.PI * gt), dir = o.glintDir;
        glint.position.set(dir * (-.62 + 1.24 * gt), body.position.y + .36 + .44 * a, .9);
        glint.material.rotation = -dir * .45; glint.material.opacity = a * .95;
        _v.copy(glint.position); drawn(glintLt.at); glintLt.at[1] -= d.bob; glintLt.at[2] = 70 / PX; glintLt.power = a * .25 * IZ(70);
      } else glintLt.power = 0;
      // a hand pressing its perch: the knock, for the draw in which it happens (contract-bisque §7)
      pressed = !!o?.press;
      if (o && pressed) { _v.copy(hands[o.press < 0 ? 0 : 1].position); drawn(knock.at); knock.at[1] = -GROUND; knock.at[2] = 0; knock.v[0] = o.pressV[0]; knock.v[1] = o.pressV[1]; }
    },
  });
  b.object.add(glow, glint);
  return Object.defineProperties(b, {
    top: { get: () => top },
    mouth: { get: () => at },
    lights: { get: () => lights },
    knock: { get: () => (pressed ? knock : null) },
  });
}
