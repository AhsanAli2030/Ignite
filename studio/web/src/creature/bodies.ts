/**
 * The three bodies drawn in code, ported from design/kiln/prototypes/creature.html: Bisque (fired clay, dipped in glaze), Clinker
 * (coal, split open on one side) and Gather (molten glass). Each is a `CreatureBody` made with `floatingBody`.
 * Each `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (of its 76 px: Gather 44, Bisque 31, Clinker 41).
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type CreatureBody, type CreatureName, type Heat } from './body';
import { css, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, damp, hash, lerp } from './math';

const _a = new THREE.Color(), _b = new THREE.Color();

let speckle: THREE.CanvasTexture | null = null;
const SPECKLE = () => {
  if (speckle) return speckle;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#f6f1e8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(70,52,38,${.12 + hash(i) * .34})`; g.beginPath(); g.arc(hash(i + .3) * 256, hash(i + .7) * 256, .5 + hash(i + .9) * 1.3, 0, TAU); g.fill(); }
  speckle = new THREE.CanvasTexture(c); speckle.colorSpace = THREE.SRGBColorSpace; speckle.wrapS = speckle.wrapT = THREE.RepeatWrapping; speckle.repeat.set(3, 2);
  return speckle;
};

/** The body's meshes go in `inner`, shifted so the middle of the body's height is the origin it squashes and turns about. */
const centred = (dy: number) => { const body = new THREE.Group(), inner = new THREE.Group(); inner.position.y = -dy; body.add(inner); return { body, inner }; };

/* ================= Bisque: fired clay, dipped in glaze ================= */
function drawBisque(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const col = css(heatCol(.3 + f.heat * .7, _a, ramp));
  g.fillStyle = g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 8 + f.heat * 18; g.lineCap = 'round';
  const cx = W / 2 + f.look[0] * W * .05, cy = H * .42 - f.look[1] * H * .07, ew = W * .092, eh = H * .36 * clamp(f.open, 0, 1.25);
  for (const s of [-1, 1]) {
    const x = cx + s * W * .17;
    if (f.arc > .5) { g.lineWidth = ew * .62; g.beginPath(); g.arc(x, cy + H * .06, W * .062, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
    else if (f.arc < -.5 || eh < H * .035) { g.lineWidth = ew * .5; g.beginPath(); g.arc(x, cy - H * .05, W * .062, Math.PI * .15, Math.PI * .85); g.stroke(); }
    else { g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ew / 2, -eh / 2, ew, eh, ew / 2); g.fill(); g.restore(); }
  }
  const my = H * .76 - f.look[1] * H * .04, mw = W * (.055 + .035 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.02 + .24 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .036; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .1, cx + mw, my); g.stroke(); }
  else { g.beginPath(); g.roundRect(cx - mw, my - mh * .35, mw * 2, mh, Math.min(mw, mh / 2)); g.fill(); }
}
function bisque(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(.07), shell = new THREE.Group(); shell.scale.set(1, 1.06, .97); inner.add(shell);
  const clay = new THREE.MeshStandardMaterial({ color: 0xdcd4c6, roughness: .86, map: SPECKLE() });
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x1c1c20, roughness: .34, clearcoat: 1, clearcoatRoughness: .1 });
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), clay));
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 32, 0, TAU, .42, 1.08), glaze));   // the dip: from the lid's seam down to the heat line
  const lid = new THREE.Group(); lid.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 16, 0, TAU, 0, .37), glaze));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), clay); knob.position.y = 1.09; knob.scale.y = .8; lid.add(knob); shell.add(lid);
  const lineMat = new THREE.MeshBasicMaterial({ color: ramp[0], toneMapped: false });
  const line = new THREE.Mesh(new THREE.TorusGeometry(Math.sin(1.5) * 1.008 + .004, .017, 10, 96), lineMat); line.rotation.x = Math.PI / 2; line.position.y = Math.cos(1.5) * 1.008; shell.add(line);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.4, .46, .14, 48), new THREE.MeshStandardMaterial({ color: 0xb7ad9c, roughness: .9 })); foot.position.y = -1; shell.add(foot);
  const face = makeFace((g, f, W, H) => drawBisque(g, f, W, H, ramp)); shell.add(new THREE.Mesh(patch(1.016, 1.42, .68, .84), faceMat(face.tex)));
  const hand = (flip: number) => {
    const g = new THREE.Group(), m = new THREE.Group(); m.scale.set(flip * 1.3, .92, 1); m.add(new THREE.Mesh(new THREE.SphereGeometry(.2, 24, 16), clay));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.203, 24, 12, 0, TAU, 0, 1.05), glaze); tip.rotation.z = -Math.PI / 2; m.add(tip); g.add(m); return g;
  };
  return floatingBody({
    body, face, colours: heat, hands: [hand(-1), hand(1)], size: { width: 2.05, height: 2.3, peek: .93 }, motion: { bob: .045, hz: .42, squash: .3 },
    heat(h, t, f) {
      heatCol(.06 + h * .86, lineMat.color, ramp);
      const hot = clamp((h - .7) / .3, 0, 1);
      lid.position.y = .035 * f.breathe * (.5 + .5 * Math.sin(t * 1.5)) + Math.abs(Math.sin(t * 23)) * .02 * hot + f.hop * .2;   // it breathes in its sleep, rattles at work, and pops with a hop
      lid.rotation.z = Math.sin(t * 31) * .022 * hot;
    },
  });
}

/* ================= Clinker: coal, split open on one side ================= */
function drawClinker(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const col = css(heatCol(.3 + f.heat * .7, _a, ramp));
  g.fillStyle = g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 6 + f.heat * 16; g.lineJoin = 'miter';
  const cx = W / 2 + f.look[0] * W * .045, cy = H * .4 - f.look[1] * H * .06, ew = W * .17, eh = H * .2 * clamp(f.open, 0, 1.25);
  for (const s of [-1, 1]) {
    g.save(); g.translate(cx + s * W * .2, cy); g.scale(s, 1);   // drawn as the right eye, mirrored for the left: +x is the outer end
    if (f.arc > .5) { g.lineWidth = H * .07; g.beginPath(); g.moveTo(-ew / 2, H * .05); g.lineTo(0, -H * .07); g.lineTo(ew / 2, H * .05); g.stroke(); }
    else if (f.arc < -.5 || eh < H * .03) { g.lineWidth = H * .035; g.beginPath(); g.moveTo(-ew / 2, 0); g.lineTo(ew / 2, H * .02); g.stroke(); }
    else { const d = f.droop * H * .09, c = ew * .16; g.beginPath(); g.moveTo(-ew / 2, -eh * .3); g.lineTo(-ew / 2 + c, -eh / 2); g.lineTo(ew / 2, -eh / 2 + d); g.lineTo(ew / 2, eh * .3 + d); g.lineTo(ew / 2 - c, eh / 2 + d); g.lineTo(-ew / 2, eh / 2); g.closePath(); g.fill(); }
    g.restore();
  }
  // the mouth is a crack: a zigzag that splits open
  const my = H * .74, mw = W * (.13 + .03 * f.wide), a = H * .04, open = H * .27 * f.mouth, xs = [-1, -.5, 0, .5, 1], ys = [0, -a, a * .6, -a * .8, 0];
  const top = xs.map((x, i) => [cx + x * mw, my + ys[i] - Math.abs(x) * f.smile * H * .06] as const);
  if (f.mouth < .06) { g.lineWidth = H * .032; g.beginPath(); top.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  else { g.beginPath(); top.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); for (let i = xs.length - 1; i >= 0; i--) g.lineTo(top[i][0], top[i][1] + open * (1 - Math.pow(Math.abs(xs[i]), 1.5)) + (i % 2 ? a : 0)); g.closePath(); g.fill(); }
}
function clinker(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(0), v = new THREE.Vector3(), w = new THREE.Vector3();
  const PAL = [0x86868e, 0x6c6c74, 0x58585f, 0x4a4a51, 0x414147].map((c) => new THREE.Color(c)), CLEFT = new THREE.Color(0x17171a);
  const lump = (r: number, detail: number, cleave: number, sx: number, sy: number) => {
    const geo = new THREE.IcosahedronGeometry(r, detail), p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {   // the same corner, wherever it is repeated, moves the same way
      v.fromBufferAttribute(p, i); const h = hash(Math.round(v.x / r * 50) * 7.1 + Math.round(v.y / r * 50) * 13.7 + Math.round(v.z / r * 50) * 29.3);
      v.multiplyScalar(.88 + h * .3); v.x *= sx; v.y *= sy; if (cleave && v.z > cleave) v.z = cleave; p.setXYZ(i, v.x, v.y, v.z);
    }
    for (let f = 0; f < p.count; f += 3) {
      let front = !!cleave, y = 0; for (let j = 0; j < 3; j++) { if (p.getZ(f + j) < cleave - .001) front = false; y += p.getY(f + j) / 3; }
      const c = front ? CLEFT : PAL[clamp(Math.floor((1 - (y / r + 1) / 2) * 3.4 + hash(f) * 1.6), 0, 4)];   // lighter on top, like Cinder's own shading
      for (let j = 0; j < 3; j++) col.set([c.r, c.g, c.b], (f + j) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
  };
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .74, metalness: .18 });
  const geo = lump(1, 1, .6, 1.06, .94); inner.add(new THREE.Mesh(geo, rock));
  // the seams that glow: some of the edges between facets, never on the face
  const eg = new THREE.EdgesGeometry(geo, 8).attributes.position, seams: [THREE.Vector3, THREE.Vector3][] = [];
  for (let i = 0; i < eg.count; i += 2) { v.fromBufferAttribute(eg, i); w.fromBufferAttribute(eg, i + 1); if ((v.z > .5 && w.z > .5) || hash(i * 3.3 + 1) > .3) continue; seams.push([v.clone(), w.clone()]); }
  const seamMat = new THREE.MeshBasicMaterial({ color: ramp[0], toneMapped: false }), im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .046, .046), seamMat, seams.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  seams.forEach(([a, b], i) => { const d = b.clone().sub(a), len = d.length(); q.setFromUnitVectors(X, d.normalize()); m4.compose(a.clone().add(b).multiplyScalar(.5 * 1.004), q, new THREE.Vector3(len * .94, 1, 1)); im.setMatrixAt(i, m4); });
  inner.add(im);
  const face = makeFace((g, f, W, H) => drawClinker(g, f, W, H, ramp)), fm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .825), faceMat(face.tex)); fm.position.z = .607; inner.add(fm);
  const hand = (flip: number) => { const g = new THREE.Group(), m = new THREE.Mesh(lump(.2, 0, 0, 1, 1), rock); m.scale.set(flip * 1.35, .76, .8); g.add(m); return g; };
  const pebbles = [0, 1, 2].map((i) => { const m = new THREE.Mesh(lump(.075 + i * .02, 0, 0, 1, 1), rock); m.userData.at = new THREE.Vector3(); inner.add(m); return m; });
  return floatingBody({
    body, face, colours: heat, hands: [hand(-1), hand(1)], size: { width: 2.1, height: 1.95, peek: 1.06 }, motion: { bob: .03, hz: .3, squash: .12 },
    heat(h, t, f) {
      heatCol(.04 + h * .9, seamMat.color, ramp);
      pebbles.forEach((m, i) => {   // a few pebbles circle it: faster when it is hot, and they settle on the ground when it sleeps
        const a = t * (.45 + h * 1.5) + i * 2.1, at = m.userData.at as THREE.Vector3;
        if (f.breathe > .5) w.set((i - 1) * .55, -1.02, .75 - Math.abs(i - 1) * .2); else w.set(Math.cos(a) * 1.5, .62 + .22 * Math.sin(a * 1.7 + i), Math.sin(a) * 1.5 - .1);
        at.set(damp(at.x, w.x, 5, f.dt), damp(at.y, w.y, 5, f.dt), damp(at.z, w.z, 5, f.dt)); m.position.copy(at); m.rotation.set(t * .4 + i, t * .3, 0);
      });
    },
  });
}

/* ================= Gather: molten glass ================= */
const GLASS_VS = 'varying vec3 vN, vV, vP; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }';
const GLASS_FS = `uniform float uHeat, uSpread; uniform vec3 uHeart, uGlass, uRim, uC0, uC1, uC2, uC3; varying vec3 vN, vV, vP;
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV); float ndv = clamp(dot(N, V), 0., 1.);
  float core = smoothstep(uSpread, 0., length(vP - uHeart)) * pow(ndv, .8);   /* the hot heart, seen through the glass */
  float t = core * (.3 + uHeat * .95);
  vec3 col = mix(uGlass, ramp(clamp(t, 0., 1.)), smoothstep(0., .3, t));
  col += uRim * pow(1. - ndv, 2.4) * (.75 - .5 * uHeat);
  float hi = pow(max(dot(N, normalize(normalize(vec3(-.45, .75, .5)) + V)), 0.), 90.) * .95 + pow(max(dot(N, normalize(normalize(vec3(.6, .3, .7)) + V)), 0.), 24.) * .1;
  gl_FragColor = vec4(col + vec3(hi), 1.);
  #include <colorspace_fragment>
}`;
function drawGather(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const white = css(_a.set('#efe8dc').lerp(_b.copy(ramp[5]), f.heat)), dark = '#131316';
  const cx = W / 2, cy = H * .4, rx = W * .104, ry = H * .25 * clamp(f.open, 0, 1.2);
  g.lineCap = 'round'; g.strokeStyle = f.heat > .55 ? dark : white;   // lines are drawn dark once the glass behind them is bright
  for (const s of [-1, 1]) {
    const x = cx + s * W * .18;
    if (f.arc > .5) { g.lineWidth = H * .06; g.beginPath(); g.arc(x, cy + H * .08, rx, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    else if (f.arc < -.5 || ry < H * .03) { g.lineWidth = H * .045; g.beginPath(); g.arc(x, cy - H * .04, rx, Math.PI * .12, Math.PI * .88); g.stroke(); }
    else {
      g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .3); g.fillStyle = white; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill(); g.clip();
      const px = f.look[0] * rx * .42, py = -f.look[1] * ry * .38;
      g.fillStyle = dark; g.beginPath(); g.arc(px, py, rx * .58, 0, TAU); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - rx * .2, py - rx * .22, rx * .17, 0, TAU); g.fill();
      g.restore();
      if (f.droop > .3) { g.lineWidth = H * .032; g.beginPath(); g.moveTo(x - s * rx * .9, cy - ry - H * .1); g.lineTo(x + s * rx * .7, cy - ry - H * .03); g.stroke(); }   // worried brows
    }
  }
  const my = H * .78, mw = W * (.05 + .03 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.03 + .2 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .04; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .11, cx + mw, my); g.stroke(); }
  else {
    g.fillStyle = '#2a0a04'; g.beginPath(); g.ellipse(cx, my, mw, mh / 2 + H * .01, 0, 0, TAU); g.fill(); g.lineWidth = H * .022; g.stroke();
    g.save(); g.clip(); g.fillStyle = css(heatCol(.45 + f.heat * .4, _a, ramp)); g.beginPath(); g.ellipse(cx, my + mh * .55, mw * .75, mh * .45, 0, 0, TAU); g.fill(); g.restore();   // the glow in its throat
  }
}
function gather(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(.12), C = (h: string) => new THREE.Color(h);
  const glass = (heart: [number, number, number]) => new THREE.ShaderMaterial({
    vertexShader: GLASS_VS, fragmentShader: GLASS_FS,
    uniforms: { uHeat: { value: .1 }, uSpread: { value: 1 }, uHeart: { value: new THREE.Vector3(...heart) }, uGlass: { value: C('#1d1d21') }, uRim: { value: C('#aab4c8') }, uC0: { value: C(heat.glass[0]) }, uC1: { value: C(heat.glass[1]) }, uC2: { value: C(heat.glass[2]) }, uC3: { value: C(heat.glass[3]) } },
  });
  const geo = new THREE.SphereGeometry(1, 64, 48); geo.rotateY(-Math.PI / 2);   // its seam goes to the back
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > 0) { const k = 1 - .2 * y * y; x *= k; z *= k; y += .16 * y * y * y; } else y *= .92; p.setXYZ(i, x, y, z); }   // a drop: narrower and a little taller at the top
  geo.computeVertexNormals();
  const mat = glass([0, -.3, .35]); inner.add(new THREE.Mesh(geo, mat));
  const face = makeFace((g, f, W, H) => drawGather(g, f, W, H, ramp)); inner.add(new THREE.Mesh(patch(1.02, 1.215, .98, .84), faceMat(face.tex)));
  const mats = [glass([0, 0, 0]), glass([0, 0, 0])];
  const hand = (i: number) => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.SphereGeometry(.19, 24, 16), mats[i])); return g; };
  const rim = mat.uniforms.uRim.value as THREE.Color;
  return floatingBody({
    body, face, colours: heat, hands: [hand(0), hand(1)], size: { width: 2, height: 2.1, peek: 1.23 }, motion: { bob: .07, hz: .6, squash: 1.6, stretch: true },
    heat(h) { mat.uniforms.uHeat.value = h; mat.uniforms.uSpread.value = lerp(1.05, 2.7, Math.pow(h, 1.5)); mats.forEach((m) => { m.uniforms.uHeat.value = h; m.uniforms.uSpread.value = lerp(.22, .5, h); }); },
    light(isLight) { rim.set(isLight ? '#8e97aa' : '#aab4c8'); },
  });
}

export const BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody> = { bisque, clinker, gather };
export type { BodyFrame };
