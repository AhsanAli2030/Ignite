/**
 * Gather: molten glass. Ported from design/kiln/prototypes/creature.html, made with `floatingBody`.
 * Its `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (44 of its 76 px).
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type Heat } from './body';
import { centred } from './bodies';
import { css, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, lerp } from './math';

const _a = new THREE.Color(), _b = new THREE.Color();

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
export function gather(heat: Heat = KILN_HEAT): CreatureBody {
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
