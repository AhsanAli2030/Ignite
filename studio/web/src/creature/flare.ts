/**
 * Flare: living flame. Made with `floatingBody`, as Bisque and Gather are: a body, two hands and a painted face. The body is a round bulb of fire that
 * narrows to a tip which licks, bends and twists; all of it is one shader (`FLAME_FS`): how much fire there is at a point (thick in the middle, thin at
 * the rim, eaten by a noise that climbs) and how hot it is (a white-gold heart low in the middle, redder toward the rim and the tip). Behind it is a
 * larger shell of loose tongues (the same shader, `uSoft` 1), so its outline is never a mesh's edge. Embers rise off it all the time, more as it heats.
 *
 * Only what is above its face moves (the face is a rigid patch on the bulb). What it does left alone (its emotes, drowsy, banked like coals asleep,
 * waking with a whoosh) comes from its ways (components/studio/characters/flare-ways.ts) through the frame and its own channels (`FlareOwn`); with
 * none it is a flame that burns, looks and hops as the behaviour asks.
 * Its `size.peek` is its top down through the bottom of its eyes: the tip is tall, so most of it.
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type Heat, type Vec3 } from './body';
import { centred, css, disc, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, hash } from './math';
import { BODY_PX } from './place';

/**
 * Flare's own channels, from its ways to its body, in world units where they are lengths. `bank`: how banked it is (0 awake to 1 a low bed of coals:
 * the flame sinks, dulls and slows). `tall`: more flame, as a fraction of its tip's height (negative: lower). `bend`: its tip bent to the viewer's
 * right. `twist`: turned about its own height, radians at the tip. `gust`: a draught, 0 to 1 (it gutters). `dx`, `dy`: a step right and down.
 * `burst`: embers thrown off at once (a new `n` throws `count` of them, `power` times as fast).
 */
export interface FlareOwn {
  bank: number; tall: number; bend: number; twist: number; gust: number; dx: number; dy: number;
  burst: { n: number; count: number; power: number };
}
declare module './body' { interface OwnFrame { flare?: FlareOwn } }

/** Its size box (world units): its ways pose its hands in halves of it, as drive.ts does. */
export const FLARE_SIZE = { width: 2, height: 2.3, peek: 1.58 };
/** Its own idle life (`FloatingParts.motion`). */
export const FLARE_MOTION = { bob: .06, hz: .7, squash: 1.3, stretch: true };
/** Px of the product's body per world unit at size 1: a light's height over the page is given in world units by it. */
const UNIT_PX = BODY_PX / FLARE_SIZE.height;
/** Half its height; the middle of its bulb under the middle of its box; the bulb's radius (the unit sphere it is made from, scaled). */
const HALF = FLARE_SIZE.height / 2, BULB_Y = -.24, K = .958;
const N_EMBER = 26;

const NOISE = `float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
/**
 * The flame moves in the vertex shader, above `uBase` only (a fraction of its height: its face is under it): tongues that swell and thin as a noise
 * climbs through them, a sideways lick that climbs too, its own height (`uTall`), a bend, a twist and a gutter. `vP` is the point before any of it,
 * so the fire's pattern is the fragment shader's own and does not swim with the shape.
 */
const FLAME_VS = `uniform float uTime, uTall, uBend, uTwist, uGust, uLick, uSeed, uBase; varying vec3 vN, vV, vP; varying float vH;
${NOISE}
void main() {
  vec3 p = position;
  float h = clamp((p.y + ${HALF.toFixed(3)}) / ${FLARE_SIZE.height.toFixed(3)}, 0., 1.), up = smoothstep(uBase, 1., h), tip = up * up;
  float n = vnoise(vec3(p.x * 2.1 + uSeed, p.y * 2.4 - uTime * 3., p.z * 2.1)) - .5;
  p.xz *= 1. + up * n * .7 * uLick;
  float a = tip * uTwist, ca = cos(a), sa = sin(a);
  p.xz = mat2(ca, -sa, sa, ca) * p.xz;
  p.y += tip * uTall * ${(HALF * .9).toFixed(3)} + up * n * .12 * uLick;
  float w = sin(p.y * 3.3 - uTime * 6. + uSeed) * .6 + sin(p.y * 6.4 - uTime * 9.5 + uSeed * 1.7) * .3;
  p.x += tip * (w * .15 * uLick + uBend) + up * uGust * (sin(uTime * 31. + p.y * 5.) * .05 + n * .22);
  p.z += tip * (vnoise(vec3(p.y * 2.2 - uTime * 2.6, uSeed, p.x)) - .5) * .28 * uLick;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; vH = h;
  gl_Position = projectionMatrix * mv;
}`;
/**
 * Fire. Colours are sRGB and the output is premultiplied: alpha is how much of the page the fire covers, so it reads on a light page as well as a
 * dark one; on a dark page it also gives off a little light of its own (`uLight` 0). `uSoft` 1 is the shell of loose tongues behind the body.
 * `uDim` (banked, asleep) pulls every temperature down toward deep ember red. No colour-space or tone-mapping step: its uniforms are sRGB already.
 */
const FLAME_FS = `uniform float uTime, uHeat, uDim, uSeed, uSoft, uLight, uBase; uniform vec3 uHeart, uC0, uC1, uC2, uC3; varying vec3 vN, vV, vP; varying float vH;
${NOISE}
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV); float ndv = clamp(dot(N, V), 0., 1.);
  float up = smoothstep(uBase, 1., vH);
  vec3 q = vec3(vP.x * 1.8, vP.y * 1.35 - uTime * 1.6, vP.z * 1.8 + uSeed);
  float n = vnoise(q) * .62 + vnoise(q * 2.4 + 3.7) * .38;
  // tongues: long streaks that climb faster than the rest
  float n2 = vnoise(vec3(vP.x * 4.2 + uSeed, vP.y * 1.15 - uTime * 2.5, vP.z * 4.2));
  // how much fire is here: thick in the middle, thin at the rim, eaten by the noise as it climbs
  float body = pow(ndv, mix(.8, 1.15, up)) * (1.2 - .3 * up) + (n - .5) * (.26 + .55 * up) + (n2 - .5) * .12;
  float wisp = ndv * (1.05 - .25 * up) + (n - .5) * 1.1 + (n2 - .5) * .5 - .1;
  float d = mix(body, wisp, uSoft);
  float a = smoothstep(.13, mix(.44, .78, uSoft), d) * mix(1., .62, uSoft);
  // how hot: the heart low in the middle; the rim and the tip redder
  float heart = smoothstep(1.25 + .7 * uHeat, 0., length(vP - uHeart));
  float t = d * .36 + heart * (.14 + .36 * uHeat) + uHeat * .15 - up * .06 + (n2 - .5) * .3 + (n - .5) * .1;
  t = mix(t, d * .4 + uHeat * .22 + (n2 - .5) * .2, uSoft);
  t = clamp(t * (1. - .58 * uDim), 0., 1.);
  vec3 c = ramp(t) * (1. + .08 * uHeat) * (1. - .22 * uDim);
  float own = (1. - uLight) * (.16 + .3 * uHeat) * (1. - .6 * uDim);
  gl_FragColor = vec4(c * a * (1. + own), a);
}`;

/** A hex colour as sRGB bytes over 255 (`THREE.Color` would make it linear, and the fire works in sRGB). */
const V3 = (hex: string) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (c: number, t: number, rate: number, dt: number) => c + (t - c) * (1 - Math.exp(-rate * dt));
const _a = new THREE.Color(), _b = new THREE.Color();

/**
 * A flame: a unit sphere whose top third is drawn up into a tip (its seam at the back), then moved and scaled so it is `FLARE_SIZE.height` tall with
 * its middle at the origin. The bulb is the sphere still: a face patch of the same radius lies on it.
 */
function flameGeo(w: number, h: number) {
  const geo = new THREE.SphereGeometry(1, w, h); geo.rotateY(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > .3) {
      const u = (y - .3) / .7, r0 = Math.sqrt(Math.max(1e-6, 1 - y * y)), r = .954 * Math.pow(1 - u, 1.3) * (1 + .9 * u), k = r / r0;
      x *= k; z *= k; y += .45 * Math.pow(u, 1.2);
    } else if (y < 0) y *= .95;
    p.setXYZ(i, x * K, (y - .25) * K, z * K);
  }
  geo.computeVertexNormals();
  return geo;
}

let soft: THREE.CanvasTexture | null = null;
const SOFT = () => (soft ??= disc([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]));

/**
 * The face on fire: dark coal ink, with a halo of the fire's own light so it reads through any heat. Tall eyes that lean a little apart at the top
 * (keen, never cross), a glint in each, warm cheeks. The open eye, the happy arc and the closed arc fade into each other, so a blink or a lid never
 * flips one into another; a lid is a straight cut coming down. Banked (`dim`), the ink turns to glowing gold: lines of light in the coals.
 */
function drawFlare(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const ink = css(_a.set('#2b0a04').lerp(_b.set('#ffd27a'), smooth(.35, .85, f.dim)));
  const cx = W / 2, cy = H * .4, rx = W * .092, ry = H * .27 * clamp(f.open, 0, 1.2);
  const halo = () => { g.shadowColor = f.dim > .5 ? 'rgba(255,150,60,.75)' : 'rgba(255,236,190,.6)'; g.shadowBlur = 7; };
  g.lineCap = 'round'; g.strokeStyle = g.fillStyle = ink; halo();
  // warm cheeks, under the eyes
  if (f.dim < .6) {
    g.save(); g.shadowBlur = 0; g.globalAlpha = (.2 + .25 * Math.max(0, f.smile)) * (1 - f.dim / .6);
    for (const s of [-1, 1]) { const r = g.createRadialGradient(cx + s * W * .27, H * .62, 0, cx + s * W * .27, H * .62, W * .075); r.addColorStop(0, '#ff3d1f'); r.addColorStop(1, 'rgba(255,61,31,0)'); g.fillStyle = r; g.fillRect(cx + s * W * .27 - W * .08, H * .62 - W * .08, W * .16, W * .16); }
    g.restore(); g.fillStyle = ink;
  }
  for (const s of [-1, 1]) {
    const x = cx + s * W * .17 + f.look[0] * W * .03, y = cy - f.look[1] * H * .045;
    const cl = Math.max(smooth(.58, .95, f.lid), 1 - smooth(H * .03, H * .09, ry)), aw = smooth(.3, .75, f.arc) * (1 - cl), ew = (1 - aw) * (1 - cl);
    if (ew > .01) {
      g.save(); g.globalAlpha = ew; g.translate(x, y); g.rotate(s * .11 - s * f.droop * .34);
      const cut = f.lid > .02 ? -ry + clamp(f.lid, 0, 1) * ry * 2 : -ry * 2;
      g.save(); if (f.lid > .02) { g.beginPath(); g.rect(-rx * 1.5, cut, rx * 3, ry * 3); g.clip(); }
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
      g.shadowBlur = 0; g.clip();
      // the glints: the fire, seen in its eye, where it looks
      const px = f.look[0] * rx * .3, py = -f.look[1] * ry * .26;
      g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(px - rx * .3, py - ry * .38, rx * .3, 0, TAU); g.fill();
      g.beginPath(); g.arc(px + rx * .28, py - ry * .08, rx * .13, 0, TAU); g.fill();
      g.restore();
      if (f.lid > .02) { g.shadowBlur = 0; g.lineWidth = H * .032; g.beginPath(); g.moveTo(-rx * 1.05, cut); g.lineTo(rx * 1.05, cut); g.stroke(); }
      g.restore(); halo(); g.fillStyle = ink;
      if (f.droop > .3) { g.lineWidth = H * .032; g.beginPath(); g.moveTo(x - s * rx * .9, y - ry - H * .1); g.lineTo(x + s * rx * .7, y - ry - H * .03); g.stroke(); }   // worried brows
    }
    if (aw > .01) { g.save(); g.globalAlpha = aw; g.lineWidth = H * .062; g.beginPath(); g.arc(x, y + H * .08, rx * 1.08, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore(); }
    if (cl > .01) { g.save(); g.globalAlpha = cl; g.lineWidth = H * .046; g.beginPath(); g.arc(x, y - H * .04, rx * 1.08, Math.PI * .12, Math.PI * .88); g.stroke(); g.restore(); }
  }
  const my = H * .78, mw = W * (.048 + .03 * f.wide) + W * .022 * Math.max(0, f.smile), mh = H * (.03 + .2 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .042; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .12, cx + mw, my); g.stroke(); }
  else {
    g.beginPath(); g.ellipse(cx, my, mw, mh / 2 + H * .01, 0, 0, TAU); g.fill();
    g.save(); g.clip(); g.shadowBlur = 0; g.fillStyle = css(heatCol(.7 + f.heat * .3, _a, ramp)); g.beginPath(); g.ellipse(cx, my + mh * .5, mw * .72, mh * .42, 0, 0, TAU); g.fill(); g.restore();   // the fire in its throat
  }
}

type Light = { at: Vec3; power: number; color: string };

export function flare(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(0), G = heat.glass.map(V3);
  const dark3 = G.map((v) => v.clone()), light3 = G.map((v, i) => v.clone().multiplyScalar(i === 3 ? .96 : .9));
  const fire = (seed: number, softness: number, base: number, heart: [number, number, number]) => new THREE.ShaderMaterial({
    vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uTall: { value: 0 }, uBend: { value: 0 }, uTwist: { value: 0 }, uGust: { value: 0 }, uLick: { value: 1 }, uSeed: { value: seed }, uBase: { value: base },
      uHeat: { value: .2 }, uDim: { value: 0 }, uSoft: { value: softness }, uLight: { value: 0 }, uHeart: { value: new THREE.Vector3(...heart) },
      uC0: { value: G[0] }, uC1: { value: G[1] }, uC2: { value: G[2] }, uC3: { value: G[3] },
    },
  });
  // drawn without depth, so the order is its own: the tongues behind 2, a hand behind 3, the body 4, its face 5, a hand in front 6, the embers 7
  const geo = flameGeo(72, 64), shellGeo = flameGeo(48, 40);
  const shellMat = fire(5.7, 1, .3, [0, -.3, .5]), shell = new THREE.Mesh(shellGeo, shellMat);
  shell.scale.set(1.26, 1.2, 1.26); shell.position.y = .1; shell.renderOrder = 2; inner.add(shell);
  const mat = fire(2.3, 0, .58, [0, BULB_Y - .2, .58]), flame = new THREE.Mesh(geo, mat); flame.renderOrder = 4; inner.add(flame);
  const face = makeFace((g, f, W, H) => drawFlare(g, f, W, H, ramp));
  const faceMesh = new THREE.Mesh(patch(1.02, 1.2, 1.2, .78), faceMat(face.tex)); faceMesh.scale.setScalar(K); faceMesh.position.y = BULB_Y; faceMesh.renderOrder = 5; inner.add(faceMesh);
  // each hand is a small flame of its own, all of it alive
  const handGeo = flameGeo(32, 28), mats = [fire(8.1, 0, .2, [0, -.3, .5]), fire(11.9, 0, .2, [0, -.3, .5])];
  const meshes = mats.map((m) => { const h = new THREE.Mesh(handGeo, m); h.scale.setScalar(.2); h.position.y = .05; return h; });
  const hands = meshes.map((m) => { const g = new THREE.Group(); g.add(m); return g; }) as [THREE.Group, THREE.Group];
  const all = [mat, shellMat, ...mats];

  // the embers: small quads that face the viewer (their group turns back as the body turns), simulated here: they rise, drift and go out
  const eGeo = new THREE.BufferGeometry(), ePos = new Float32Array(N_EMBER * 12), eCol = new Float32Array(N_EMBER * 16), eUv = new Float32Array(N_EMBER * 8), eIdx: number[] = [];
  for (let i = 0; i < N_EMBER; i++) { eUv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); eIdx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3)); eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 4)); eGeo.setAttribute('uv', new THREE.BufferAttribute(eUv, 2)); eGeo.setIndex(eIdx);
  const eMat = new THREE.MeshBasicMaterial({ map: SOFT(), vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const embers = new THREE.Mesh(eGeo, eMat); embers.frustumCulled = false; embers.renderOrder = 7;
  const eHolder = new THREE.Group(); eHolder.add(embers);
  const E = Array.from({ length: N_EMBER }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, age: 0, life: 1, d: .06, seed: 0 }));
  const hotC = new THREE.Color(heat.spark), midC = new THREE.Color(heat.glow[0]), coldC = new THREE.Color(heat.ramp[2]);
  let due = 0, bursts = -1, nth = 0;
  /** One ember leaves the flame: off the top of it, or (a burst) from all round its shoulders, `power` times as fast. */
  const spawn = (y0: number, tall: number, power: number, wide: boolean) => {
    const e = E.find((x) => !x.on); if (!e) return;
    const r = hash(++nth * 1.37), r2 = hash(nth * 2.11 + .4), up = wide ? .1 + .5 * r2 : .35 + .6 * r2;
    e.on = true; e.seed = r * 40; e.age = 0; e.life = (.7 + .9 * r2) * (wide ? .9 : 1); e.d = (.045 + .05 * r) * (wide ? 1.15 : 1);
    e.x = (r - .5) * (wide ? 1.5 : .9) * (1 - up * .6); e.y = y0 + up * (HALF * (1 + tall)); e.z = .2 + .5 * hash(nth * 3.3);
    e.vx = (r - .5) * (wide ? 2.2 : .5) * power; e.vy = (.7 + .9 * r2) * power;
  };

  // what it says after each draw, as drawn (body.ts `CreatureBody`): made once, written every draw
  const fireL: Light = { at: [0, 0, 40 / UNIT_PX], power: .16, color: heat.glow[0] }, lights: readonly Light[] = [fireL];
  const top: Vec3 = [0, HALF, 0];
  let time = 0, bend = 0, tall = 0, lp = .16, isLight = false;

  const fb = floatingBody({
    body, face, colours: heat, hands, size: FLARE_SIZE, motion: FLARE_MOTION,
    light(l) { isLight = l; const c = l ? light3 : dark3; for (let i = 0; i < G.length; i++) G[i].copy(c[i]); for (const m of all) m.uniforms.uLight.value = l ? 1 : 0; eMat.blending = l ? THREE.NormalBlending : THREE.AdditiveBlending; eMat.needsUpdate = true; },
    place(d, f) {   // banked it settles low, a little shorter, and nearly stops bobbing; a step aside and down moves it all
      const o = f.own.flare;
      if (!o) return;
      d.bob *= 1 - .9 * o.bank; d.breath *= 1 - .4 * o.bank; d.stretch = (1 + d.stretch) * (1 - .1 * o.bank) - 1; d.lift -= o.dy + .2 * o.bank; d.x += o.dx;
    },
    heat(h, _t, f, d) {
      const o = f.own.flare, dt = f.dt, still = f.time === 0, bank = o?.bank ?? 0;   // reduced motion holds the time at 0: the flame is a still one
      // its own clock: a hot flame burns faster, a banked one barely moves
      if (!still) time += dt * (1 + .9 * h) * (1 - .72 * bank);
      // the tip trails a move (the body leans into one: `roll`), a beat late; its height follows its heat, a hop and its ways
      bend = ease(bend, f.roll * 1.5 + (o?.bend ?? 0), still ? 99 : 7, dt);
      tall = ease(tall, .2 * h + .5 * Math.max(0, f.squash) - .55 * bank + (o?.tall ?? 0), still ? 99 : 9, dt);
      const lick = (.8 + .5 * h) * (1 - .6 * bank) + (o?.gust ?? 0) * .9;
      for (let i = 0; i < all.length; i++) {
        const u = all[i].uniforms, hand = i > 1;
        u.uTime.value = time; u.uHeat.value = h; u.uDim.value = f.dim; u.uLick.value = lick * (hand ? .8 : 1); u.uGust.value = o?.gust ?? 0;
        u.uTall.value = hand ? tall * .5 : tall; u.uBend.value = bend * (hand ? 1.6 : 1); u.uTwist.value = hand ? 0 : (o?.twist ?? 0);
      }
      const ct = Math.cos(f.turn), st = Math.sin(f.turn);
      for (let i = 0; i < 2; i++) { const at = f.hands[i]; meshes[i].renderOrder = -at[0] * st + at[2] * ct > 0 ? 6 : 3; }   // in front of the body or behind it, as it turns

      // the embers: a few always, many when it is hot, a handful at once when its ways throw them; none banked low, none under reduced motion
      const cy = body.position.y, sy = body.scale.y, x = fb.object.position.x;
      eHolder.rotation.y = -fb.object.rotation.y; eHolder.position.set(0, 0, 0);
      if (still) { for (const e of E) e.on = false; }
      else {
        due += dt * (2.2 + 13 * Math.pow(clamp((h - .25) / .75, 0, 1), 1.4)) * (1 - .93 * bank);
        while (due >= 1) { due -= 1; spawn(cy + BULB_Y * sy, tall, 1, false); }
        if (o && o.burst.n !== bursts) { if (bursts >= 0) for (let k = 0; k < o.burst.count; k++) spawn(cy + BULB_Y * sy, tall, o.burst.power, true); bursts = o.burst.n; }
      }
      const fade = isLight ? .85 : 1;
      for (let i = 0; i < N_EMBER; i++) {
        const e = E[i], p = i * 12, c = i * 16;
        let a = 0;
        if (e.on) {
          e.age += dt;
          if (e.age >= e.life) e.on = false;
          else {
            const u = e.age / e.life;
            e.vy += (.5 - e.vy * .5) * dt; e.vx += (Math.sin(e.seed + time * 3.1) * 1.1 - e.vx * 1.6) * dt;   // it rises on the warm air and drifts
            e.x += e.vx * dt; e.y += e.vy * dt;
            a = smooth(0, .12, u) * (1 - smooth(.55, 1, u)) * (.75 + .25 * Math.sin(e.seed * 3 + time * 17)) * fade;
            _a.copy(hotC).lerp(midC, smooth(.1, .55, u)).lerp(coldC, smooth(.5, 1, u));
          }
        }
        const r = e.d * (e.on ? 1 - .5 * e.age / e.life : 0), ex = x + e.x, ey = e.y, ez = e.z;
        ePos[p] = ex - r; ePos[p + 1] = ey - r; ePos[p + 2] = ez; ePos[p + 3] = ex + r; ePos[p + 4] = ey - r; ePos[p + 5] = ez;
        ePos[p + 6] = ex + r; ePos[p + 7] = ey + r; ePos[p + 8] = ez; ePos[p + 9] = ex - r; ePos[p + 10] = ey + r; ePos[p + 11] = ez;
        for (let k = 0; k < 4; k++) { eCol[c + k * 4] = _a.r; eCol[c + k * 4 + 1] = _a.g; eCol[c + k * 4 + 2] = _a.b; eCol[c + k * 4 + 3] = a; }
      }
      eGeo.attributes.position.needsUpdate = true; eGeo.attributes.color.needsUpdate = true;

      // its light on what it hovers over: a fire's, never quite steady; faint banked, strong when it is hot. It keeps to its perch: the bob is not in it
      const flick = still ? 1 : 1 + .1 * Math.sin(time * 13.7) + .07 * Math.sin(time * 23.3 + 1.3);
      lp = ease(lp, (.2 + .62 * Math.pow(clamp(h, 0, 1), 1.2)) * (1 - .7 * f.dim), 12, dt);
      fireL.at[0] = x; fireL.at[1] = cy - d.bob + (BULB_Y - .5) * sy; fireL.power = lp * flick;
      top[0] = x; top[1] = HALF * (1 + .4 * tall);
    },
  });
  fb.object.add(eHolder);
  return Object.defineProperties(fb, {
    lights: { get: () => lights },
    top: { get: () => top },
  });
}
