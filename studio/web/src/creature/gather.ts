/**
 * Gather: molten glass, frosted at rest (docs/superpowers/specs/2026-11-22-gather-and-bisque/contract-gather.md §3). Made with `floatingBody`.
 * The glass is translucent: what is behind it shows through softly. Its outline is drawn on the page too (`frost`), where a backdrop blur
 * (creature/frost.ts) makes the frost read. What it does left alone (its emotes, drowsy, asleep, waking) comes to it from its ways
 * (components/studio/characters/gather-ways.ts) through the frame and its own channels (`GatherOwn`).
 * Its `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (44 of its 76 px).
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type Heat, type Vec3 } from './body';
import { centred, css, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState, type Placing } from './floating';
import { mixHex } from './frost';
import { TAU, clamp, lerp } from './math';
import { BODY_PX } from './place';

/**
 * Gather's own channels, from its ways to its body (contract-gather §9), in world units where they are lengths. `sl`: how asleep (0 to 1; it stills
 * the bob and the breathing). `xsy`: extra height, as a fraction (the width keeps the volume, the underside stays where it was). `dx`, `dy`: a step
 * right and down. `glassP`: more power for its glass's own light. `refl`: the power of its reflection on the perch. `rip`: the last ripple asked
 * for over the glass (a new `n` starts it). `spark`: the spark it tosses to itself, as drawn (`d` px across), and its light (`lx`, `ly`; `z` page px
 * in front of the page, `p` power). `knock`: the last time that spark hit the perch (a new `n`), with its velocity in world units a second (y up).
 */
export interface GatherOwn {
  sl: number; xsy: number; dx: number; dy: number; glassP: number; refl: number;
  rip: { n: number; x: number; y: number; z: number; a: number };
  spark: { on: boolean; x: number; y: number; d: number; a: number; lx: number; ly: number; z: number; p: number };
  knock: { n: number; x: number; y: number; vx: number; vy: number };
}
declare module './body' { interface OwnFrame { gather?: GatherOwn } }

/**
 * Its own idle life (`FloatingParts.motion`). Its ways (gather-ways.ts `measure`) repeat floatingBody's placing with these and `placeGather`, so a held
 * spark sits in the hand as the hand is drawn: a change here, to `placeGather` or to floating.ts's placing is a change there.
 */
export const GATHER_MOTION = { bob: .07, hz: .6, squash: 1.6, stretch: true };
/**
 * Its say in how it is placed (contract-gather §3.6): asleep the bob and the breathing still; a stretch keeps the volume and the underside stays where
 * it was; a step aside and down moves it all.
 */
export function placeGather(d: Placing, o: GatherOwn) {
  d.bob *= 1 - .95 * o.sl; d.breath *= 1 - o.sl;
  d.stretch = o.xsy;
  d.lift += 1.04 * (1 + d.squash + d.breath) * o.xsy - o.dy;
  d.x = o.dx;
}
/** Px of the product's body per world unit at size 1 (36.2): Gather's page px (a light's height, a hit's speed) go through it. */
export const UNIT_PX = BODY_PX / 2.1;
/** The perch's edge, in world units under the middle of the body (stage.ts: it hovers a fifth of its height over its shadow). */
export const PERCH_Y = -(1.05 + .2 * 2.1);

const GLASS_VS = 'varying vec3 vN, vV, vP; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }';
const NOISE = `float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
/**
 * Frosted glass, as the prototype has it (gather.js:103-141, contract-gather §3.1), with the product's own view direction (its camera is a perspective
 * one, the prototype's orthographic). Colours are sRGB and the output is premultiplied: alpha is how much of the page the glass covers, and the colour is
 * the light it sends back (the milky veil, the rim, the soft sheen, the light that came through, the heart). No colour-space or tone-mapping step: its
 * uniforms are sRGB already (contract-gather H3).
 */
const FROST_FS = `uniform float uHeat, uSpread, uSeed, uThick, uDim, uRipT, uRipA; uniform vec3 uHeart, uMilk, uShade, uRim, uC0, uC1, uC2, uC3, uRipO; varying vec3 vN, vV, vP;
${NOISE}
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV); float ndv = clamp(dot(N, V), 0., 1.);
  vec3 Nf = normalize(N + (vec3(vnoise(vP * 30. + uSeed), vnoise(vP * 30. + 9.1), 0.) - .5) * .05);
  // a ripple: a ring that runs out from uRipO over the glass and bends the light as it passes (uRipA is 0 when none runs)
  float rw = uRipT * 2.4 - length(vP - uRipO);
  float ring = sin(rw * 9.) * exp(-rw * rw * 3.2) * uRipA * exp(-uRipT * 1.2);
  Nf = normalize(Nf + vec3(normalize(vP.xy - uRipO.xy + vec2(.001)) * ring * .6, 0.));
  vec3 Ld = normalize(vec3(-.45, .75, .5)), H = normalize(Ld + V);
  float fres = pow(1. - ndv, 2.2);
  float thick = pow(ndv, .7) * uThick;
  float wrap = clamp(dot(Nf, Ld) * .5 + .5, 0., 1.);
  vec3 veilCol = mix(uShade, uMilk, smoothstep(.25, .95, wrap));
  float veil = .19 + .07 * thick;
  float nh = max(dot(Nf, H), 0.);
  float hi = pow(nh, 5.) * .3 + pow(nh, 28.) * .14;
  float through = smoothstep(1.05, .0, length(vP.xy - vec2(.26, -.56))) * (.35 + .65 * ndv);
  float edge = smoothstep(.6, 1., 1. - ndv);
  float core = pow(smoothstep(uSpread, 0., length(vP - uHeart)), 1.6) * pow(ndv, .8);
  float t = core * (.3 + uHeat * .95);
  vec3 heart = ramp(clamp(t, 0., 1.)) * smoothstep(.04, .5, t) * (.36 + .7 * uHeat);
  vec3 lit = veilCol * veil * (.8 + .5 * wrap) + uMilk * through * .42 + uRim * (fres * .75 + edge * .3) + vec3(hi);
  lit += uMilk * abs(ring) * .2;
  float a = clamp(veil + fres * .45 + edge * .12 + hi * .4 + through * .14 + abs(ring) * .05, 0., 1.);
  float e = max(heart.r, max(heart.g, heart.b));
  // asleep (uDim to 1): a duller, cooler glass. The light it sends back thins and leans blue; it stays glass, never dark and never grey.
  vec3 outc = lit + heart;
  outc = mix(outc, vec3(dot(outc, vec3(.3, .55, .15))) * vec3(.74, .96, 1.3), uDim * .5) * (1. - .3 * uDim);
  gl_FragColor = vec4(outc, clamp(a + e * .45, 0., 1.));
}`;

/** A hex colour as sRGB bytes over 255 (contract-gather H3: `THREE.Color` would make it linear, and the frost works in sRGB). */
const V3 = (hex: string) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const WHITE = new THREE.Vector3(1, 1, 1);
/**
 * A heat's colours as the frost and Gather's lights use them (contract-gather §2), worked out from the heat so any palette works: its own blue
 * (`glass[1]`) thinned toward white for the milky veil, the rim and the shade; the light of a spark (`glow[0]` a quarter of the way to `spark`); and the
 * sparks that rise off a hot head (`spark` itself drifts teal when it is dimmed and added).
 */
export const frostColours = (heat: Heat) => {
  const g1 = V3(heat.glass[1]);
  return {
    milk: WHITE.clone().lerp(g1, .42), rim: WHITE.clone().lerp(g1, .5), shade: g1.clone().lerp(WHITE, .1),
    hotl: mixHex(heat.glow[0], heat.spark, .25), heatSpark: mixHex(heat.glow[0], heat.spark, .3),
  };
};

/**
 * The light theme (spec §11.6 and contract-gather §3.7, both amended at build; tuned by eye, as the prototype has only its dark room). The frost only adds
 * light, so on a light page the dark theme's pale colours run past white: the blue clips first, and the glass reads paper-white with a cyan edge. Here they
 * are deeper, from the heat's glow (`glow[0]`), so the glass tints the page:
 * - the veil and the light through it (`milk`): `glow[0]` `MILK_TO_WHITE` of the way to white, times `MILK_DIM`;
 * - the shade side: `glow[0]` itself;
 * - the rim: `glow[0]` times `RIM_LIGHT`.
 * For Gather that is milk #3b4f6b, shade #3f8fff and rim #204880. On Home at rest the rim then measures at hue 215 (it was 202, cyan) and the shade side
 * at hue 215, a clear pale blue.
 */
const MILK_TO_WHITE = .4, MILK_DIM = .42, RIM_LIGHT = .5;
/**
 * The light theme's hot heart: the heat's own ramp, as in both themes (#5cc8ff at its middle), times this, so that added to a light page it does not run
 * past white and glare.
 */
const RAMP_LIGHT = .55;

const _a = new THREE.Color(), _b = new THREE.Color();
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/**
 * The face on frosted glass (gather.js:286-322, contract-gather §3.3). Light ink on the pale glass, dark (`dark`) only once the hot heart fills the face,
 * and every line carries a soft halo of the other tone, so it reads through the flip and on any glass. The open eye, the happy arc and the closed arc
 * fade into each other, so a blink or a lid never flips one into another. A lid is a straight cut coming down from the top. Asleep, the lines dim.
 */
function drawGather(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[], dark: boolean) {
  const white = css(_a.set('#efe8dc').lerp(_b.copy(ramp[5]), f.heat)), black = '#131316';
  const cx = W / 2, cy = H * .4, rx = W * .104, ry = H * .25 * clamp(f.open, 0, 1.2);
  const halo = () => { g.shadowColor = dark ? 'rgba(232,240,255,.7)' : 'rgba(4,10,28,.6)'; g.shadowBlur = 7; };
  g.lineCap = 'round'; g.strokeStyle = dark ? black : white; halo();
  const A0 = 1 - .35 * f.dim;   // asleep, the lines dim with the glass
  for (const s of [-1, 1]) {
    const x = cx + s * W * .18;
    // how shut the eye is (a lid, or a blink) and how much it is the happy arc
    const cl = Math.max(smooth(.58, .95, f.lid), 1 - smooth(H * .03, H * .09, ry)), aw = smooth(.3, .75, f.arc) * (1 - cl), ew = (1 - aw) * (1 - cl);
    if (ew > .01) {
      g.save(); g.globalAlpha = A0 * ew; g.translate(x, cy); g.rotate(-s * f.droop * .3); g.fillStyle = white;
      const cut = f.lid > .02 ? -ry + clamp(f.lid, 0, 1) * ry * 2 : -ry * 2;   // a lid comes down from the top: the eye is only what is under the cut
      g.save(); if (f.lid > .02) { g.beginPath(); g.rect(-rx * 1.4, cut, rx * 2.8, ry * 3); g.clip(); }
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
      g.shadowBlur = 0; g.clip();
      const px = f.look[0] * rx * .42, py = -f.look[1] * ry * .38;
      g.fillStyle = black; g.beginPath(); g.arc(px, py, rx * .58, 0, TAU); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - rx * .2, py - rx * .22, rx * .17, 0, TAU); g.fill();
      g.restore();
      if (f.lid > .02) { g.shadowBlur = 0; g.lineWidth = H * .03; g.beginPath(); g.moveTo(-rx * 1.05, cut); g.lineTo(rx * 1.05, cut + s * f.droop * rx * .25); g.stroke(); }
      g.restore(); halo();
      if (f.droop > .3) { g.lineWidth = H * .032; g.beginPath(); g.moveTo(x - s * rx * .9, cy - ry - H * .1); g.lineTo(x + s * rx * .7, cy - ry - H * .03); g.stroke(); }   // worried brows
    }
    if (aw > .01) { g.save(); g.globalAlpha = A0 * aw; g.lineWidth = H * .06; g.beginPath(); g.arc(x, cy + H * .08, rx, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore(); }
    if (cl > .01) { g.save(); g.globalAlpha = A0 * cl; g.lineWidth = H * .045; g.beginPath(); g.arc(x, cy - H * .04, rx, Math.PI * .12, Math.PI * .88); g.stroke(); g.restore(); }
  }
  const my = H * .78, mw = W * (.05 + .03 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.03 + .2 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .04; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .11, cx + mw, my); g.stroke(); }
  else {
    g.fillStyle = '#2a0a04'; g.beginPath(); g.ellipse(cx, my, mw, mh / 2 + H * .01, 0, 0, TAU); g.fill(); g.lineWidth = H * .022; g.stroke();
    g.save(); g.clip(); g.shadowBlur = 0; g.fillStyle = css(heatCol(.45 + f.heat * .4, _a, ramp)); g.beginPath(); g.ellipse(cx, my + mh * .55, mw * .75, mh * .45, 0, 0, TAU); g.fill(); g.restore();   // the glow in its throat
  }
}

type Light = { at: Vec3; power: number; color: string };
/** `c` eased toward `t` at `rate` a second (gather.js `lite`). */
const ease = (c: number, t: number, rate: number, dt: number) => c + (t - c) * (1 - Math.exp(-rate * dt));

export function gather(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(.12), col = frostColours(heat), G = heat.glass.map(V3);
  /** The ripple running over the glass (in the body's own space): where it starts, its age and its strength, and the last one asked for. */
  const rip = { t: 9, a: 0, o: new THREE.Vector3(0, 1, .3), n: 0 };
  const frost = (heart: [number, number, number], seed: number, thick: number) => new THREE.ShaderMaterial({
    vertexShader: GLASS_VS, fragmentShader: FROST_FS, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
    uniforms: {
      uDim: { value: 0 }, uRipT: { value: 9 }, uRipA: { value: 0 }, uRipO: { value: rip.o },
      uHeat: { value: .1 }, uSpread: { value: 1 }, uSeed: { value: seed }, uThick: { value: thick }, uHeart: { value: new THREE.Vector3(...heart) },
      uMilk: { value: col.milk }, uShade: { value: col.shade }, uRim: { value: col.rim }, uC0: { value: G[0] }, uC1: { value: G[1] }, uC2: { value: G[2] }, uC3: { value: G[3] },
    },
  });
  const geo = new THREE.SphereGeometry(1, 64, 48); geo.rotateY(-Math.PI / 2);   // its seam goes to the back
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > 0) { const k = 1 - .2 * y * y; x *= k; z *= k; y += .16 * y * y * y; } else y *= .92; p.setXYZ(i, x, y, z); }   // a drop: narrower and a little taller at the top
  geo.computeVertexNormals();
  // the frost draws without depth, so the order is its own (contract-gather H6): the hand behind 3, the body 4, its face 5, the hand in front 6
  const mat = frost([0, -.3, .35], 3.1, 1), glass = new THREE.Mesh(geo, mat); glass.renderOrder = 4; inner.add(glass);
  let dark = false;   // the ink: dark once the heart fills the face (over .8), light again under .72, so it never flickers at the edge
  const face = makeFace((g, f, W, H) => drawGather(g, f, W, H, ramp, dark), (f) => { if (f.heat > .8) dark = true; else if (f.heat < .72) dark = false; return dark ? 'd' : ''; });
  const faceMesh = new THREE.Mesh(patch(1.02, 1.215, .98, .84), faceMat(face.tex)); faceMesh.renderOrder = 5; inner.add(faceMesh);
  // each hand is a unit sphere at .19, the size the frost was made for (contract-gather H4), in a group that floatingBody places and stretches.
  // The hands ripple with the body: they share its ripple, at no strength.
  const ball = new THREE.SphereGeometry(1, 40, 28), mats = [frost([0, 0, 0], 7.3, .6), frost([0, 0, 0], 10.3, .6)];
  const meshes = mats.map((m) => { const h = new THREE.Mesh(ball, m); h.scale.setScalar(.19); return h; });
  const hands = meshes.map((m) => { const g = new THREE.Group(); g.add(m); return g; }) as [THREE.Group, THREE.Group];

  // what it says after each draw, as drawn (body.ts `CreatureBody`): made once, written every draw
  const outline = { x: 0, y: 0, rx: .92, ry: 1.04 * .91, sx: 1, sy: 1, roll: 0, a: 1 };   // a little inside the glass, so the blur never shows past its edge
  const glassL: Light = { at: [0, 0, 45 / UNIT_PX], power: .1, color: heat.glow[1] }, reflL: Light = { at: [0, 0, 17 / UNIT_PX], power: 0, color: heat.glow[0] };
  const sparkL: Light = { at: [0, 0, 60 / UNIT_PX], power: 0, color: col.hotl };
  const lights: readonly Light[] = [glassL, reflL, sparkL];
  const bit = { at: [0, 0, 0] as Vec3, d: 12, a: 0 }, none: readonly (typeof bit)[] = [], one: readonly (typeof bit)[] = [bit];
  const hit = { at: [0, 0, 0] as Vec3, v: [0, 0] as [number, number], mass: .7 };
  let bits = none, knock: typeof hit | null = null, knocks = -1, gz = 45, gp = .1, rp = 0;

  // the light theme (contract-gather §3.7, spec §11.6): a blue-tinted milk, shade and rim, and a dimmed hot ramp, so the frost reads blue on a light page.
  // The three materials share these vectors (sRGB, never `THREE.Color`: contract-gather H2).
  const G0 = V3(heat.glow[0]);
  const dark3 = { milk: col.milk.clone(), rim: col.rim.clone(), shade: col.shade.clone(), ramp: G.map((v) => v.clone()) };
  const light3 = { milk: G0.clone().lerp(WHITE, MILK_TO_WHITE).multiplyScalar(MILK_DIM), rim: G0.clone().multiplyScalar(RIM_LIGHT), shade: G0.clone(), ramp: G.map((v) => v.clone().multiplyScalar(RAMP_LIGHT)) };
  const fb = floatingBody({
    body, face, colours: heat, hands, size: { width: 2, height: 2.1, peek: 1.23 }, motion: GATHER_MOTION,
    light(isLight) { const c = isLight ? light3 : dark3; col.milk.copy(c.milk); col.rim.copy(c.rim); col.shade.copy(c.shade); for (let i = 0; i < G.length; i++) G[i].copy(c.ramp[i]); },
    place(d, f) { const o = f.own.gather; if (o) placeGather(d, o); },
    heat(h, _t, f, d) {
      const o = f.own.gather, ct = Math.cos(f.turn), st = Math.sin(f.turn), dt = f.dt;
      mat.uniforms.uHeat.value = h; mat.uniforms.uSpread.value = lerp(.95, 1.9, Math.pow(h, 1.5)); mat.uniforms.uDim.value = f.dim;   // frosted: the heart stays a heart
      for (let i = 0; i < 2; i++) {
        const u = mats[i].uniforms, at = f.hands[i];
        u.uHeat.value = h; u.uSpread.value = lerp(.22, .5, h) / .19; u.uDim.value = f.dim;
        meshes[i].renderOrder = -at[0] * st + at[2] * ct > 0 ? 6 : 3;   // in front of the body or behind it, as it turns
      }
      // a ripple: a new one starts where its ways asked, and runs for 3 s
      if (o && o.rip.n !== rip.n) { rip.n = o.rip.n; rip.o.set(o.rip.x, o.rip.y, o.rip.z); rip.t = 0; rip.a = o.rip.a; }
      rip.t += dt; mat.uniforms.uRipT.value = rip.t; mat.uniforms.uRipA.value = rip.t < 3 ? rip.a : 0;

      // the outline it was drawn with, which the backdrop blur follows: its middle, its squash and its roll (contract-gather §3.4)
      const cy = body.position.y, sy = body.scale.y, x = fb.object.position.x;
      outline.x = x; outline.y = cy; outline.sx = body.scale.x; outline.sy = sy; outline.roll = body.rotation.z;
      // its glass's own light, on what it hovers over (contract-gather §5.2): faint at rest, up to .8 hot; the higher it is, the wider and dimmer. It
      // keeps to its perch: the bob is not in it (body.ts `lights`; a hop is)
      const bottom = cy - d.bob - 1.04 * sy, heatP = clamp((h - .12) / .88, 0, 1);
      gz = ease(gz, 20 + Math.max(14.4, 1.579 * Math.max(0, bottom - PERCH_Y) * UNIT_PX), 6, dt);
      gp = ease(gp, (.1 + .7 * Math.pow(heatP, 1.3)) * (1 - .6 * f.dim) + (o?.glassP ?? 0), 12, dt);
      glassL.at[0] = x; glassL.at[1] = cy - d.bob - .572 * sy; glassL.at[2] = gz / UNIT_PX; glassL.power = gp;
      // its reflection on the perch's edge under it (the Reflection emote), shimmering a little
      const refl = o?.refl ?? 0;
      rp = ease(rp, refl, 10, dt);
      reflL.at[0] = x + 1.9 / UNIT_PX * Math.sin(f.time * 3.1) * clamp(refl * 3, 0, 1); reflL.at[1] = PERCH_Y - 4 / UNIT_PX; reflL.power = rp;
      // the spark it tosses to itself (drawn on the page beside the canvas: `bits`), its light, and its knock on the perch
      const s = o?.spark;
      sparkL.at[0] = s?.lx ?? 0; sparkL.at[1] = s?.ly ?? 0; sparkL.at[2] = (s?.z ?? 60) / UNIT_PX; sparkL.power = s?.p ?? 0;
      if (s?.on) { bit.at[0] = s.x; bit.at[1] = s.y; bit.d = s.d; bit.a = s.a; bits = one; } else bits = none;
      knock = null;
      if (o && o.knock.n !== knocks) {
        if (knocks >= 0) {   // the velocity it hits with, in page px a second (y down), as fast as the prototype's close-up ran it (spec §11.4)
          knock = hit;
          hit.at[0] = o.knock.x; hit.at[1] = o.knock.y; hit.v[0] = o.knock.vx * UNIT_PX * 1.579; hit.v[1] = -o.knock.vy * UNIT_PX * 1.579;
        }
        knocks = o.knock.n;
      }
    },
  });
  return Object.defineProperties(fb, {
    frost: { get: () => outline },
    lights: { get: () => lights },
    knock: { get: () => knock },
    bits: { get: () => bits },
  });
}
