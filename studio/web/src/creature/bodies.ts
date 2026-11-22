/**
 * The two bodies drawn in code, ported from design/kiln/prototypes/creature.html: Bisque (fired clay, dipped in glaze) and Gather
 * (molten glass). Each is a `CreatureBody` made with `floatingBody`.
 * Each `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (of its 76 px: Gather 44, Bisque 31).
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type CreatureBody, type CreatureName, type Heat } from './body';
import { css, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, hash, lerp } from './math';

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

export const BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody> = { bisque, gather };
export type { BodyFrame };
