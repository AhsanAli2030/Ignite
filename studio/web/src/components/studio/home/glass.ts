/**
 * The glass the piece is formed on (spec 2026-11-17-studio-home-alive-design.md §3): one plate, drawn in one shader on a canvas that lies under the sheet's parts and
 * leans with them (it is a child of the sheet: the browser tilts both, the shader is only told the tilt so that its light moves as a real plate's would).
 * A rounded box from its distance field, a bevel lit at the rim, and heat inside: a low warmth while the piece is being made, and a bloom where a part has just landed,
 * which cools. It grows from a bead to the size of its sheet on a spring. Dark in both themes, like the character: it is an object on the page, not a panel of it.
 *
 * No WebGL (or the context is lost): `glass()` answers null (or calls `lost`), and the sheet draws a flat plate in CSS instead (forming.css `[data-flat]`).
 * The canvas is its own, made in `host` and taken away with the plate, and its context is given back then: a browser keeps only so many, and takes the oldest
 * away when there are more (the character's would be next).
 */
import { HEAT } from '@/lib/studio/heat';
import type { Palette } from '@/lib/studio/palette';

const M = 48;   // px of canvas around the plate, for its shadow
const BEAD = 56, ROUND = 20;
const SPOTS = 8, SPOT_HEAT = 0.85, SPOT_COOL = 0.8;   // a landing's bloom, and the seconds it takes to lose most of it

const VS = `attribute vec2 a; uniform vec2 uPlane; varying vec2 vP; void main() { vP = a * uPlane * .5; gl_Position = vec4(a, 0., 1.); }`;
const FS = `precision highp float;
varying vec2 vP;
uniform vec2 uHalf; uniform float uR, uBevel, uHeat, uAA, uD, uShade;
uniform vec3 uSpot[${SPOTS}]; uniform mat3 uT; uniform vec3 uGlass, uRim, uC0, uC1, uC2, uC3;
float sd(vec2 p) { vec2 q = abs(p) - uHalf + uR; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uR; }
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  float d = sd(vP);
  float body = 1. - smoothstep(-uAA, uAA, d);
  float sh = (1. - smoothstep(-8., 26., sd(vP + vec2(0., 12.)))) * uShade;
  vec2 e = vec2(.75, 0.);
  vec2 g = vec2(sd(vP + e.xy) - sd(vP - e.xy), sd(vP + e.yx) - sd(vP - e.yx));
  g /= max(length(g), 1e-4);
  float t = clamp(-d / uBevel, 0., 1.);
  vec3 N = normalize(vec3(g * (1. - t) * (1. - t) * 2.6, 1.));
  vec3 V = uT * normalize(vec3(-vP, uD));
  float ndv = clamp(dot(N, V), 0., 1.);
  float h = uHeat * .4 * smoothstep(1.25, .1, length(vP / max(uHalf, vec2(1.))));
  for (int i = 0; i < ${SPOTS}; i++) { vec2 q = vP - uSpot[i].xy; h += uSpot[i].z * exp(-dot(q, q) / 2304.); }
  h = clamp(h, 0., 1.);
  vec3 col = mix(uGlass, ramp(h), smoothstep(0., .42, h) * (.4 + .6 * t));
  col += uRim * pow(1. - ndv, 2.) * .85;
  col += vec3(pow(max(dot(N, normalize(uT * vec3(-.4417, .7362, .4908) + V)), 0.), 70.) * .85 + pow(max(dot(N, normalize(uT * vec3(.6189, .3094, .7220) + V)), 0.), 18.) * .08);
  float a = body + sh * (1. - body);
  gl_FragColor = vec4(srgb(col * body / max(a, 1e-4)) * a, a);
}`;

/** A colour as the shader counts in it (linear light). */
const lin = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const COLOURS: Record<string, string> = { uGlass: '#17171b', uRim: '#aab4c8' };

export type Glass = {
  /** The sheet is `w` by `h` (its own px) and drawn `s` times that: the plate goes to that size, on its spring, or at once (`jump`: the column is being resized, or motion is reduced). */
  fit(w: number, h: number, s: number, jump?: boolean): void;
  /** Nothing is on the sheet: the next plate grows from a bead again. */
  clear(): void;
  /** How warm the whole plate is, 0 to 1 (it gets there in its own time: quickly up, slowly down). */
  heat(v: number): void;
  /** A part has landed: a bloom under it, which cools. `at` says where the part is now (px from the sheet's middle, y down; null: gone), asked every frame the bloom is drawn, so that it stays under a part that slides. `k` (1): how much of one. */
  spot(at: () => [number, number] | null, k?: number): void;
  /** How the sheet leans, in degrees as CSS has them (`rotateX`, `rotateY`). */
  tilt(rx: number, ry: number): void;
  dispose(): void;
};

export function glass(host: HTMLElement, lost: () => void): Glass | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  host.append(canvas);
  const end = () => { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); };
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.bindAttribLocation(prog, 0, 'a');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { end(); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  for (const [n, hex] of Object.entries(COLOURS)) gl.uniform3fv(U(n), lin(hex));
  /** The ramp is the page's palette's (`<html data-palette>`: none is Kiln's, and neither is one this build no longer has: a tab left open on the old `clinker`); the program is in use before its uniforms are set. */
  const paint = () => {
    const room = (document.documentElement.dataset.palette ?? 'kiln') as Palette;
    gl.useProgram(prog);
    (HEAT[room] ?? HEAT.kiln).glass.forEach((hex, i) => gl.uniform3fv(U(`uC${i}`), lin(hex)));
  };
  paint();
  const u = { plane: U('uPlane'), half: U('uHalf'), r: U('uR'), bevel: U('uBevel'), heat: U('uHeat'), aa: U('uAA'), d: U('uD'), shade: U('uShade'), spot: U('uSpot[0]'), t: U('uT') };

  const { spring, run } = window.Kiln.motion;
  const W = spring({ value: BEAD, damping: 0.92, response: 0.5 }), H = spring({ value: BEAD, damping: 0.92, response: 0.5 }), formed = spring({ value: 0, damping: 1, response: 0.45 });
  const spots = new Float32Array(SPOTS * 3), under: ((() => [number, number] | null) | null)[] = Array(SPOTS).fill(null);
  let s = 1, heat = 0, heatTo = 0, rx = 0, ry = 0, cw = 0, ch = 0, stop: (() => void) | null = null, dead = false, seeded = true;

  /** The canvas is as large as the plate is or is going to be, whichever is larger, and its shadow's room. */
  const size = (w: number, h: number) => {
    cw = Math.ceil(w) + 2 * M; ch = Math.ceil(h) + 2 * M;
    canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
  };
  const draw = () => {
    const k = Math.min(2, devicePixelRatio || 1) * s, pw = Math.max(1, Math.round(cw * k)), ph = Math.max(1, Math.round(ch * k));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    gl.viewport(0, 0, pw, ph);
    const w = W.value, h = H.value, least = Math.min(w, h) / 2;
    gl.uniform2f(u.plane, cw, ch); gl.uniform2f(u.half, w / 2, h / 2);
    gl.uniform1f(u.r, least + (Math.min(ROUND, least) - least) * formed.value);
    gl.uniform1f(u.bevel, Math.min(14, Math.max(6, least * 0.36)));
    gl.uniform1f(u.heat, heat); gl.uniform1f(u.aa, Math.max(0.6, 1 / k)); gl.uniform1f(u.d, 900 / s);
    gl.uniform1f(u.shade, parseFloat(getComputedStyle(canvas).getPropertyValue('--s-fr-shade')) || 0.7);
    gl.uniform3fv(u.spot, spots);
    // the plate's turn, undone: the light and the eye, told in the plate's own axes (y up). CSS: rotateX(a) rotateY(b)
    const a = (rx * Math.PI) / 180, b = (ry * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    gl.uniformMatrix3fv(u.t, false, [cb, 0, sb, -sa * sb, ca, sa * cb, -ca * sb, -sa, ca * cb]);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const kick = () => {
    if (dead) return;
    stop ??= run((dt) => {
      let busy = [W.step(dt), H.step(dt), formed.step(dt)].some(Boolean);   // (each is stepped: no short circuit)
      heat += (heatTo - heat) * (1 - Math.exp(-dt * (heatTo > heat ? 4 : 1.2)));
      if (Math.abs(heat - heatTo) > 0.004) busy = true; else heat = heatTo;
      for (let i = 2; i < spots.length; i += 3) {
        if (spots[i] <= 0.004) { spots[i] = 0; under[(i - 2) / 3] = null; continue; }
        spots[i] *= Math.exp(-dt / SPOT_COOL); busy = true;
        const at = under[(i - 2) / 3]?.();   // where its part is now
        if (at) { spots[i - 2] = at[0]; spots[i - 1] = -at[1]; }
      }
      if (!busy && (cw > W.target + 2 * M + 1 || ch > H.target + 2 * M + 1)) size(W.target, H.target);   // it has shrunk: the canvas follows
      draw();
      if (!busy) { stop = null; return false; }
    });
  };
  const onLost = () => { dead = true; stop?.(); stop = null; lost(); };
  canvas.addEventListener('webglcontextlost', onLost);
  // the theme (the plate's shadow is not the same on a light page) and the palette (its heat is the room's)
  const relit = new MutationObserver(() => { paint(); kick(); });
  relit.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] });

  return {
    fit(w, h, scale, jump) {
      s = scale;
      if (jump) { W.set(w); H.set(h); formed.set(1); } else { if (seeded) { W.set(BEAD); H.set(BEAD); formed.set(0); } W.to(w); H.to(h); formed.to(1); }
      seeded = false;
      size(Math.max(w, W.value), Math.max(h, H.value));
      if (jump && !dead) draw();   // (now: a canvas that is resized is emptied)
      kick();
    },
    clear() { seeded = true; spots.fill(0); under.fill(null); },
    heat(v) { heatTo = v; kick(); },
    spot(where, k = 1) {
      const p = where();
      if (!p) return;
      let at = 2;
      for (let i = 2; i < spots.length; i += 3) if (spots[i] < spots[at]) at = i;   // the coolest is the one given up
      spots[at - 2] = p[0]; spots[at - 1] = -p[1]; spots[at] = SPOT_HEAT * k; under[(at - 2) / 3] = where;
      kick();
    },
    tilt(a, b) { rx = a; ry = b; kick(); },
    dispose() { dead = true; stop?.(); stop = null; relit.disconnect(); canvas.removeEventListener('webglcontextlost', onLost); end(); },
  };
}
