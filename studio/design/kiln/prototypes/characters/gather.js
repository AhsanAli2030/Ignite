/*
 * Gather, molten glass, v4: v3 and all of it, plus what it does when left alone: seven emotes (stretch, a spark to itself, peek, shiver, spin, hum,
 * reflection), then drowsy, asleep (a low dull-blue dome, slow breath, small dreams) and two wake-ups (a shudder and a spring back; an embarrassed start).
 * New in v4: scene `alone` (the whole ladder on a compressed clock), `pointer(x, y)` (a look, a peek, a wake-up), the "Next emote" button.
 * Everything new is a layer over the v3 driver: emotes and the sleep layer write small additive deviations (XE, XS) that are eased into the
 * driver's frame (applyX), so nothing pops, an emote can be let go of at any moment, and the scenes never know.
 * v3 was: v2 (today's Gather, ported, then enhanced), now blue and lit: what glows lights what it nears, and what it touches gives.
 * v3 adds: the glass, the sparks and the beads are blue (all from api.heat); every spark, thought, ember and the glass itself is an api.light;
 * every contact (a skip on a bar, a landing on the piece, a bounce, the arrival of a trip) is an api.hit with its real velocity and a mass.
 * v2 was: today's Gather, ported, then enhanced. A motion sketch for the person to react to, not product code.
 * three.js 0.160.1 (global) and Kiln.motion. Ported from studio/web/src: creature/bodies.ts (gather), floating.ts, drive.ts, live.ts
 * (the glide, hops, reactions, `juggle`), stage.ts (shadow, glow, heat sparks); components/studio/thread/play.ts (the juggled sparks,
 * MANNER.gather, the tricks, the throw at the pieces) and workspace/ember.ts (the shot).
 * Kept from v1: the frosted glass ("Today's glass" swaps today's back), the face rule, the camera and the contact shadow.
 * New: what is thrown flies on true gravity, and what lands stays, settles and cools before it fades ("Today's timing" swaps today's back).
 * Units: the pane's px. The sparks live in its y-down px (play.ts lives in the viewport's); the 3D body in world px, y up (world y = -pane y).
 * The product draws the body 76 px tall; this close-up draws it 120, so product px (lengths, speeds, gravity) are scaled by Z. Times are the product's.
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sgn = () => (Math.random() < .5 ? -1 : 1);
  /** 0 to 1 and back: rises over `up` from t0, holds, falls over `down` (smooth both ways). */
  const env = (t, t0, up, hold, down) => smooth(t0, t0 + up, t) * (1 - smooth(t0 + up + hold, t0 + up + hold + down, t));
  /** A quick attack and a decay, from t0: a beat, a flicker. Peaks near 1 for a small `a` against `d`. */
  const pulse = (t, t0, a, d) => (t < t0 ? 0 : (1 - Math.exp(-(t - t0) / a)) * Math.exp(-(t - t0) / d));
  /** A spring for values that live between 0 and 1 (Kiln's settles within .05 of its target, which is a lot there): the same exact step, a fine rest. */
  const fine = (response, damping) => {
    const s = { value: 0, velocity: 0, target: 0, response: response || .35, damping: damping == null ? 1 : damping,
      to(t, r, d) { s.target = t; if (r != null) s.response = r; if (d != null) s.damping = d; return s; },
      set(v) { s.value = s.target = v; s.velocity = 0; return s; },
      push(v) { s.velocity += v; return s; },
      step(dt) {
        const w = TAU / s.response, z = clamp(s.damping, .05, 1), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
        if (z === 1) { const b = v + w * a; s.value = s.target + (a + b * dt) * e; s.velocity = (b - w * (a + b * dt)) * e; }
        else { const wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt); s.value = s.target + e * (a * cs + c * sn); s.velocity = e * (v * cs - (a * wd + c * z * w) * sn); }
        return s.value;
      } };
    return s;
  };

  /* Kiln.motion's spring and point, for a page without the bundle: the same exact step, the same API. */
  function ownMotion() {
    function spring(o) {
      o = o || {};
      const s = {
        value: o.value || 0, target: o.target != null ? o.target : o.value || 0, velocity: o.velocity || 0,
        damping: o.damping != null ? o.damping : 1, response: o.response || .35,
        to(t, p) { s.target = t; if (p) { if (p.damping != null) s.damping = p.damping; if (p.response != null) s.response = p.response; } return s; },
        set(v) { s.value = s.target = v; s.velocity = 0; return s; },
        push(v) { s.velocity += v; return s; },
        step(dt) {
          if (!(dt > 0)) return !s.settled();
          const w = TAU / s.response, z = clamp(s.damping, .05, 1), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
          if (z === 1) { const b = v + w * a; s.value = s.target + (a + b * dt) * e; s.velocity = (b - w * (a + b * dt)) * e; }
          else {
            const wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt);
            s.value = s.target + e * (a * cs + c * sn); s.velocity = e * (v * cs - (a * wd + c * z * w) * sn);
          }
          if (s.settled()) { s.value = s.target; s.velocity = 0; return false; }
          return true;
        },
        settled(eps) { eps = eps || .05; return Math.abs(s.value - s.target) < eps && Math.abs(s.velocity) < eps; },
      };
      return s;
    }
    function point(o) {
      o = o || {};
      const p = {
        x: spring({ value: o.x, target: o.tx, velocity: o.vx, damping: o.damping, response: o.response }),
        y: spring({ value: o.y, target: o.ty, velocity: o.vy, damping: o.damping, response: o.response }),
        to(x, y, q) { p.x.to(x, q); p.y.to(y, q); return p; }, set(x, y) { p.x.set(x); p.y.set(y); return p; },
        step(dt) { const a = p.x.step(dt), b = p.y.step(dt); return a || b; },
        settled(e) { return p.x.settled(e) && p.y.settled(e); }, velocity() { return [p.x.velocity, p.y.velocity]; },
      };
      return p;
    }
    return { spring, point };
  }

  /* ---------------- shaders (v1's: today's glass, and the frosted glass) ---------------- */
  // The camera is orthographic, so the view direction is the same everywhere: (0, 0, 1).
  const GLASS_VS = `varying vec3 vN, vV, vP;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = vec3(0., 0., 1.); vP = position; gl_Position = projectionMatrix * mv; }`;
  // Today's glass, exactly as bodies.ts has it: an opaque near-black ball lit only by its heart.
  const TODAY_FS = `uniform float uHeat, uSpread; uniform vec3 uHeart, uGlass, uRim, uC0, uC1, uC2, uC3; varying vec3 vN, vV, vP;
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV); float ndv = clamp(dot(N, V), 0., 1.);
  float core = smoothstep(uSpread, 0., length(vP - uHeart)) * pow(ndv, .8);
  float t = core * (.3 + uHeat * .95);
  vec3 col = mix(uGlass, ramp(clamp(t, 0., 1.)), smoothstep(0., .3, t));
  col += uRim * pow(1. - ndv, 2.4) * (.75 - .5 * uHeat);
  float hi = pow(max(dot(N, normalize(normalize(vec3(-.45, .75, .5)) + V)), 0.), 90.) * .95 + pow(max(dot(N, normalize(normalize(vec3(.6, .3, .7)) + V)), 0.), 24.) * .1;
  gl_FragColor = vec4(col + vec3(hi), 1.);
  #include <colorspace_fragment>
}`;
  const NOISE = `float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
  // Frosted glass. Colours are sRGB and the output is premultiplied: alpha is how much of the page the glass covers, and the colour is the
  // light it sends back (the milky veil, the rim, the soft sheen, the light that came through, the heart). A backdrop-filter layer shaped to
  // the body blurs the page behind it; the shader fakes the rest (ground-glass normals, grain).
  const FROST_FS = `uniform float uHeat, uSpread, uSeed, uThick, uDim, uRipT, uRipA; uniform vec3 uHeart, uMilk, uShade, uRim, uC0, uC1, uC2, uC3, uRipO; varying vec3 vN, vV, vP;
${NOISE}
vec3 ramp(float t) { return t < .33 ? mix(uC0, uC1, t / .33) : t < .66 ? mix(uC1, uC2, (t - .33) / .33) : mix(uC2, uC3, clamp((t - .66) / .34, 0., 1.)); }
void main() {
  vec3 N = normalize(vN); float ndv = clamp(N.z, 0., 1.);
  vec3 Nf = normalize(N + (vec3(vnoise(vP * 30. + uSeed), vnoise(vP * 30. + 9.1), 0.) - .5) * .05);
  // a ripple: a ring that runs out from uRipO over the glass and bends the light as it passes (uRipA is 0 when none runs)
  float rw = uRipT * 2.4 - length(vP - uRipO);
  float ring = sin(rw * 9.) * exp(-rw * rw * 3.2) * uRipA * exp(-uRipT * 1.2);
  Nf = normalize(Nf + vec3(normalize(vP.xy - uRipO.xy + vec2(.001)) * ring * .6, 0.));
  vec3 Ld = normalize(vec3(-.45, .75, .5)), H = normalize(Ld + vec3(0., 0., 1.));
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

  window.Scenes = window.Scenes || {};
  window.Scenes.gather = function mount(api) {
    const THREE = window.THREE;
    if (!THREE) throw new Error('three.js did not load');
    const M = (window.Kiln && window.Kiln.motion) || ownMotion();
    const pane = api.pane, heat = api.heat, RM = !!api.reduced;

    /* ---------------- sizes ---------------- */
    const BODY_PX = 120, U = BODY_PX / 2.1;       // the product's body is 2.1 units tall (BodySize.height): px per unit
    const Z = BODY_PX / 76;                       // the product draws it 76 px tall (place.ts BODY_PX): product px to this close-up's
    const HU = 1.05, HW = 1;                      // half its height and half its width, in units: the hands and the lift are in these
    const GAP = .2 * 2.1 * U;                     // stage.ts GAP: it hovers a fifth of its height over its shadow
    const RISE = GAP + HU * U, STAND = GAP + 2.1 * U;   // from the edge up to its middle, and to its top (live.ts `rise`, `stand`)
    const FOOT = STAND + 6 * Z;                   // live.ts foot().hh: what it takes up above an edge
    const MARGIN = HW * U + 10 * Z;               // live.ts spotX: how far in from a perch's ends it stands
    const MAN = { g: 1450 * Z, toss: 1.2, pace: 1, sway: 1.25, size: 11 };   // play.ts MANNER.gather: molten glass, round drops thrown high, a little slow to fall

    /* ---------------- colours ---------------- */
    const V3 = (hex) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
    // the frosted glass is the heat's own blue (glass[1]) thinned toward white: a milky veil, a mid-blue shade, a pale blue rim. Never cyan, never grey.
    const GL = heat.glass.map(V3), R = heat.ramp;
    const thin = (k) => new THREE.Vector3(1, 1, 1).lerp(GL[1], k);
    const MILK = thin(.42), RIM = thin(.5), SHADE = GL[1].clone().lerp(new THREE.Vector3(1, 1, 1), .1);
    const hexV = (v) => '#' + [v.x, v.y, v.z].map((c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

    /* ---------------- light and touch (the host's api.light and api.hit) ----------------
       Whatever glows owns one light: the juggled sparks, a thrown spark or the ember (and the bead it leaves), and the glass itself. The host keeps every light
       it is given, so they come from a pool and are reused, never made per frame. Each frame a light's z (px in front of the surfaces) and power ease toward
       what the object's physics says (far = wide and dim, at contact = a tight bright pool), so nothing pops in or out. A landed bead's pool cools with it:
       its power follows the bead's own heat and fade, and its colour steps from the spark's blue toward the ramp's deep blue (a few steps, not per frame). */
    const LIGHT = api.light || (() => ({ set() {}, off() {}, color() {} })), HIT = api.hit || (() => null);
    const HOTL = V3(heat.glow[0]).lerp(V3(heat.spark), .25), COLDL = V3(R[2]);
    const COOL = [0, 1, 2, 3, 4, 5].map((i) => hexV(HOTL.clone().lerp(COLDL, i / 5)));
    const pool = [], allGlow = [], fading = [];
    const TINT = hexV(HOTL);
    const glow = (z0) => {
      let g = pool.pop();
      if (!g) { g = { l: LIGHT(COOL[0]), step: 0, p: 0, z: 60, x: 0, y: 0 }; allGlow.push(g); }
      if (g.step) { g.step = 0; g.l.color(COOL[0]); }
      g.p = 0; g.z = z0 || 60; return g;
    };
    const glowOff = (g) => { g.l.off(); g.p = 0; pool.push(g); };
    const lite = (g, x, y, z, p, dt, kz, kp) => {   // at (x, y) pane px, easing z and power toward (z, p), rates in 1/s
      g.z += (z - g.z) * (1 - Math.exp(-(kz || 8) * dt)); g.p += (p - g.p) * (1 - Math.exp(-(kp || 14) * dt)); g.x = x; g.y = y;
      g.l.set(x, y, g.z, g.p);
    };
    const warm = (g, temp) => { const k = Math.min(5, Math.floor((1 - clamp(temp, 0, 1)) * 6)); if (k !== g.step) { g.step = k; g.l.color(COOL[k]); } };
    // a light whose object is leaving: it follows (x0, y0) to (x1, y1) and dims out over `dur` after `delay`, then goes back to the pool
    const retire = (g, x0, y0, x1, y1, delay, dur) => { fading.push({ g, x0, y0, x1, y1, delay, dur, p0: g.p, t: 0 }); };
    function stepFading(dt) {
      for (let i = fading.length - 1; i >= 0; i--) {
        const q = fading[i]; q.t += dt;
        const u = clamp((q.t - q.delay) / q.dur, 0, 1), e = u * u;
        q.g.l.set(lerp(q.x0, q.x1, e), lerp(q.y0, q.y1, e), q.g.z, q.p0 * (1 - u));
        if (u >= 1) { glowOff(q.g); fading.splice(i, 1); }
      }
    }

    /* ---------------- the canvas, the frost layer under it, and the DOM the sparks are drawn in ---------------- */
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3';
    const frost = document.createElement('div');
    frost.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:2;transform-origin:50% 50%;will-change:transform;' +
      'border-radius:50% 50% 50% 50% / 60% 60% 40% 40%;backdrop-filter:blur(5px) saturate(1.2);-webkit-backdrop-filter:blur(5px) saturate(1.2)';
    const FROST_W = 2 * U * .92, FROST_H = 2.08 * U * .91;   // a little inside the glass, so the blur never shows past its edge
    frost.style.width = FROST_W + 'px'; frost.style.height = FROST_H + 'px';
    // the sparks are the page's own, drawn over everything (play.ts): here a layer over the canvas, in the pane.
    const layer = document.createElement('div'); layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:4';
    pane.append(frost, canvas, layer);
    if (!document.getElementById('g2-style')) {   // play.css .s-spark (Gather's drop), pointing.css .s-ember, at this close-up's size
      const st = document.createElement('style'); st.id = 'g2-style';
      const z = (v) => (v * Z).toFixed(1) + 'px';
      st.textContent = `
.g2-s, .g2-b { --tint:${TINT}; }
.g2-s, .g2-e, .g2-b { position:absolute; left:0; top:0; width:var(--d); height:var(--d); margin:calc(var(--d) / -2) 0 0 calc(var(--d) / -2); border-radius:50%; pointer-events:none; will-change:transform,opacity; }
.g2-s { background:var(--tint); }   /* --tint: the spark's blue, from the heat (the room's --amber is a sky blue that goes teal when dim) */
.g2-s--head, .g2-b__h--drop { background:radial-gradient(circle at 34% 30%, #fff 0 16%, var(--spark) 42%, var(--tint) 100%); box-shadow:0 0 0 ${z(1.5)} var(--ember), 0 0 ${z(14)} ${z(3)} var(--ember); }
.g2-e { background:var(--ember); opacity:0; }
.g2-e--head::after, .g2-b__h--ember::after { content:""; position:absolute; inset:27%; border-radius:50%; background:var(--spark); }
.g2-b > b { position:absolute; inset:0; border-radius:50%; }
.g2-b__h--ember { background:var(--ember); box-shadow:0 0 ${z(10)} ${z(2)} var(--ember); }
.g2-lit { position:absolute; inset:0; border-radius:inherit; background:var(--ember); opacity:0; transition:opacity .3s ease; pointer-events:none; }
.g2-lit[data-on] { opacity:.9; transition-duration:80ms; }`;
      document.head.append(st);
    }

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, 1, 0, -1, -2000, 2000);

    /* ---------------- where things are (pane px, y down), read from the elements ---------------- */
    const L = { W: 1, H: 1, home: { l: 0, r: 0, t: 0, x: 0, w: 0 }, piece: { l: 0, r: 0, t: 0, w: 0, h: 0, x: 0, cy: 0 }, bars: [] };
    const bars = [...api.home.querySelectorAll('i')], lit = bars.map((b) => { const d = document.createElement('div'); d.className = 'g2-lit'; b.append(d); return d; });   // a child of its bar: it moves with the bar when the bar is hit
    let dirty = true;
    function box(el, out) {
      // the layout box (offset chain, as the host measures), not getBoundingClientRect: a card being hit is moved by a transform and must not shift the perches
      let x = 0, y = 0, n = el;
      while (n && n !== pane) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      out.l = x; out.t = y; out.w = el.offsetWidth; out.h = el.offsetHeight; out.r = out.l + out.w; out.x = out.l + out.w / 2;
      return out;
    }
    function measure() {
      dirty = false;
      L.W = Math.max(1, pane.clientWidth); L.H = Math.max(1, pane.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(L.W, L.H, false);
      cam.left = 0; cam.right = L.W; cam.top = 0; cam.bottom = -L.H; cam.updateProjectionMatrix();
      box(api.home, L.home); box(api.target, L.piece); L.piece.cy = L.piece.t + L.piece.h / 2;
      L.bars = bars.map((b, i) => box(b, L.bars[i] || {}));
    }
    if (window.ResizeObserver) new ResizeObserver(() => { dirty = true; }).observe(pane);
    window.addEventListener('resize', () => { dirty = true; });
    // where the shot lands: a third in from the piece's left, in its body. Where the three thoughts land: across its body.
    const SPOTS = [[.24, .46], [.55, .72], [.8, .4]];
    const shotSpot = (o) => { const P = L.piece; o.x = P.l + P.w / 3; o.y = P.t + 30 + (P.h - 30) * .42; return o; };
    const thoughtSpot = (i, o) => { const P = L.piece, s = SPOTS[i % 3]; o.x = P.l + P.w * s[0]; o.y = P.t + 30 + (P.h - 30) * s[1]; return o; };

    /* ---------------- the body (bodies.ts: gather), in floating.ts's hierarchy ---------------- */
    const C = (h) => new THREE.Color(h);
    const todayMat = (heart) => new THREE.ShaderMaterial({ vertexShader: GLASS_VS, fragmentShader: TODAY_FS,
      uniforms: { uHeat: { value: .1 }, uSpread: { value: 1 }, uHeart: { value: new THREE.Vector3(heart[0], heart[1], heart[2]) }, uGlass: { value: C('#1d1d21') }, uRim: { value: C('#aab4c8') }, uC0: { value: C(heat.glass[0]) }, uC1: { value: C(heat.glass[1]) }, uC2: { value: C(heat.glass[2]) }, uC3: { value: C(heat.glass[3]) } } });
    const rip = { t: 9, a: 0, o: new THREE.Vector3(0, 1, .3) };   // the ripple that runs over the glass: where it starts (the body's own space), its age and its strength
    const frostMat = (heart, seed, thick) => new THREE.ShaderMaterial({ vertexShader: GLASS_VS, fragmentShader: FROST_FS, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
      uniforms: { uDim: { value: 0 }, uRipT: { value: 9 }, uRipA: { value: 0 }, uRipO: { value: rip.o }, uHeat: { value: .1 }, uSpread: { value: 1 }, uSeed: { value: seed }, uThick: { value: thick }, uHeart: { value: new THREE.Vector3(heart[0], heart[1], heart[2]) }, uMilk: { value: MILK }, uShade: { value: SHADE }, uRim: { value: RIM }, uC0: { value: GL[0] }, uC1: { value: GL[1] }, uC2: { value: GL[2] }, uC3: { value: GL[3] } } });
    const geo = new THREE.SphereGeometry(1, 64, 48); geo.rotateY(-Math.PI / 2);   // its seam goes to the back
    { const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > 0) { const k = 1 - .2 * y * y; x *= k; z *= k; y += .16 * y * y * y; } else y *= .92; p.setXYZ(i, x, y, z); }   // a drop: narrower and a little taller at the top
      geo.computeVertexNormals(); }
    const bodyToday = todayMat([0, -.3, .35]), bodyFrost = frostMat([0, -.3, .35], 3.1, 1);
    // floating.ts: `object` turns (yaw) with its hands; `body` squashes, lifts and tilts about its middle; `inner` puts the drop's middle there
    const obj = new THREE.Group(), bodyG = new THREE.Group(), inner = new THREE.Group();
    obj.add(bodyG); bodyG.add(inner); inner.position.y = -.12; scene.add(obj); obj.scale.setScalar(U);
    const bodyMesh = new THREE.Mesh(geo, bodyFrost); bodyMesh.renderOrder = 4; inner.add(bodyMesh);

    /* the face, painted on a canvas and worn on the body (floating.ts makeFace, bodies.ts drawGather; v1's readability rule) */
    const FW = 256, FH = 176, fcv = document.createElement('canvas'); fcv.width = FW; fcv.height = FH;
    const fg = fcv.getContext('2d'), ftex = new THREE.CanvasTexture(fcv); ftex.colorSpace = THREE.SRGBColorSpace; ftex.anisotropy = 4;
    const faceMesh = new THREE.Mesh(new THREE.SphereGeometry(1.02, 32, 24, Math.PI / 2 - 1.215 / 2, 1.215, .98, .84), new THREE.MeshBasicMaterial({ map: ftex, transparent: true, depthWrite: false, toneMapped: false }));
    faceMesh.renderOrder = 5; inner.add(faceMesh);
    const ramp = R.map((h) => new THREE.Color(h)), _a = new THREE.Color(), _b = new THREE.Color();
    const heatCol = (h, out) => { const x = clamp(h, 0, 1) * 5, i = Math.min(4, Math.floor(x)); return out.copy(ramp[i]).lerp(ramp[i + 1], x - i); };
    const css = (c) => '#' + c.getHexString();
    const F = { open: .9, lx: 0, ly: 0, arc: 0, droop: 0, mouth: 0, wide: .5, smile: .25, heat: .12, lid: 0, dim: 0, dark: false };
    let today = false;
    function drawFace(g, f, W, H) {
      const white = css(_a.set('#efe8dc').lerp(_b.copy(ramp[5]), f.heat)), dark = '#131316';
      const cx = W / 2, cy = H * .4, rx = W * .104, ry = H * .25 * clamp(f.open, 0, 1.2);
      // today: lines go dark once the glass behind them is bright (heat > .55). Frosted: the pale glass stays dim enough for light lines until the
      // hot heart really fills the face, and each line carries a soft halo of the other tone, so it reads through the flip and on any glass.
      const inkDark = today ? f.heat > .55 : f.dark, ink = inkDark ? dark : white;
      const halo = () => { if (!today) { g.shadowColor = inkDark ? 'rgba(232,240,255,.7)' : 'rgba(4,10,28,.6)'; g.shadowBlur = 7; } };
      g.lineCap = 'round'; g.strokeStyle = ink; halo();
      const A0 = 1 - .35 * f.dim;   // asleep, the lines dim with the glass
      for (const s of [-1, 1]) {
        const x = cx + s * W * .18;
        // how shut the eye is (a lid, or a blink) and how much it is the happy arc: they fade into each other, so a blink or a lid never flips
        const cl = Math.max(smooth(.58, .95, f.lid), 1 - smooth(H * .03, H * .09, ry)), aw = smooth(.3, .75, f.arc) * (1 - cl), ew = (1 - aw) * (1 - cl);
        if (ew > .01) {
          g.save(); g.globalAlpha = A0 * ew; g.translate(x, cy); g.rotate(-s * f.droop * .3); g.fillStyle = white;
          const cut = f.lid > .02 ? -ry + clamp(f.lid, 0, 1) * ry * 2 : -ry * 2;   // a lid comes down from the top: the eye is only what is under the cut
          g.save(); if (f.lid > .02) { g.beginPath(); g.rect(-rx * 1.4, cut, rx * 2.8, ry * 3); g.clip(); }
          g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
          g.shadowBlur = 0; g.clip();
          const px = f.lx * rx * .42, py = -f.ly * ry * .38;
          g.fillStyle = dark; g.beginPath(); g.arc(px, py, rx * .58, 0, TAU); g.fill();
          g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - rx * .2, py - rx * .22, rx * .17, 0, TAU); g.fill();
          g.restore();
          if (f.lid > .02) { g.shadowBlur = 0; g.lineWidth = H * .03; g.beginPath(); g.moveTo(-rx * 1.05, cut); g.lineTo(rx * 1.05, cut + s * f.droop * rx * .25); g.stroke(); }
          g.restore(); halo();
          if (f.droop > .3) { g.lineWidth = H * .032; g.beginPath(); g.moveTo(x - s * rx * .9, cy - ry - H * .1); g.lineTo(x + s * rx * .7, cy - ry - H * .03); g.stroke(); }
        }
        if (aw > .01) { g.save(); g.globalAlpha = A0 * aw; g.lineWidth = H * .06; g.beginPath(); g.arc(x, cy + H * .08, rx, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore(); }
        if (cl > .01) { g.save(); g.globalAlpha = A0 * cl; g.lineWidth = H * .045; g.beginPath(); g.arc(x, cy - H * .04, rx, Math.PI * .12, Math.PI * .88); g.stroke(); g.restore(); }
      }
      const my = H * .78, mw = W * (.05 + .03 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.03 + .2 * f.mouth);
      if (f.mouth < .06) { g.lineWidth = H * .04; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .11, cx + mw, my); g.stroke(); }
      else {
        g.fillStyle = '#2a0a04'; g.beginPath(); g.ellipse(cx, my, mw, mh / 2 + H * .01, 0, 0, TAU); g.fill(); g.lineWidth = H * .022; g.stroke();
        g.save(); g.clip(); g.shadowBlur = 0; g.fillStyle = css(heatCol(.45 + f.heat * .4, _a)); g.beginPath(); g.ellipse(cx, my + mh * .55, mw * .75, mh * .45, 0, 0, TAU); g.fill(); g.restore();
      }
    }
    const painted = new Float32Array(13).fill(-9), pv = new Float32Array(13);
    function paintFace() {   // repaints only when something on the face moved
      pv[0] = F.open; pv[1] = F.lx; pv[2] = F.ly; pv[3] = F.arc; pv[4] = F.droop; pv[5] = F.mouth; pv[6] = F.wide; pv[7] = F.smile; pv[8] = F.heat; pv[9] = F.dark ? 1 : 0; pv[10] = today ? 1 : 0; pv[11] = F.lid; pv[12] = F.dim;
      let same = true;
      for (let i = 0; i < 13; i++) if (Math.abs(pv[i] - painted[i]) > .0025) { same = false; painted[i] = pv[i]; }
      if (same) return;
      fg.clearRect(0, 0, FW, FH); fg.save(); drawFace(fg, F, FW, FH); fg.restore(); ftex.needsUpdate = true;
    }

    /* the two hands: small glass blobs floating beside it, children of `object` (floating.ts) */
    const SPH = new THREE.SphereGeometry(1, 40, 28), QUAD = new THREE.PlaneGeometry(1, 1);
    const hands = [0, 1].map((i) => {
      const frostM = frostMat([0, 0, 0], 7.3 + i * 3, .6), todayM = todayMat([0, 0, 0]);
      const g = new THREE.Group(), mesh = new THREE.Mesh(SPH, frostM); mesh.scale.setScalar(.19); g.add(mesh); obj.add(g);
      return { g, mesh, frostM, todayM };
    });

    /* ---------------- the stage (stage.ts, v1's contact shadow): shadows on the edges, the light the glass casts, the glow, the heat sparks ---------------- */
    const disc = (stops) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const SHADOW = disc([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
    const SOFT = disc([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
    const flat = (tex, add, order, color) => {
      const m = new THREE.Mesh(QUAD, new THREE.MeshBasicMaterial({ map: tex, color: color || 0xffffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
      m.renderOrder = order; scene.add(m); return m;
    };
    const edges = ['home', 'piece'].map((name) => ({ name, shadow: flat(SHADOW, false, 0), caustic: flat(SOFT, true, 0, new THREE.Color(hexV(RIM))), floor: flat(SOFT, true, 0, new THREE.Color(heat.glow[1])) }));
    const glass = glow(45); glass.l.color(hexV(V3(heat.glow[1])));   // its own light, kept for good (the glass is never "gone"); in its glow colour
    const reflL = glow(17); reflL.l.color(hexV(V3(heat.glow[0])));   // v4: the reflection of its glow on the edge under it (the Reflection emote); kept for good, dark unless lit
    const halo = flat(SOFT, true, 2, new THREE.Color(heat.glow[0]));
    let stepDt = 1 / 60;
    // stage.ts: when it is hot, sparks rise off the top of its head (each now fades in and out instead of wrapping round)
    const N_SPARK = 14, sparkPos = new Float32Array(N_SPARK * 3), sparkCol = new Float32Array(N_SPARK * 3), sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3)); sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
    const sparkC = new THREE.Color(hexV(V3(heat.glow[0]).lerp(V3(heat.spark), .3)));   // the blue end of the spark colour: dimmed additive sparks drift teal otherwise
    const heatSparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: .075 * U * 1.5, map: SOFT, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, sizeAttenuation: false }));
    heatSparks.frustumCulled = false; heatSparks.renderOrder = 7; scene.add(heatSparks);

    /* ---------------- drive.ts: from what it is doing to one frame ---------------- */
    const REST0 = { open: .9, heat: .1, yaw: 0, pitch: 0, roll: 0, lift: 0, smile: .2, arc: 0, droop: 0, hop: 0, shake: 0, breathe: 0 };
    const KEYS = Object.keys(REST0);
    const MOOD = {
      idle: { heat: .12, smile: .25, hands: 'rest' },
      working: { open: .72, heat: 1, yaw: .32, pitch: .1, lift: .02, smile: 0, hands: 'work', look: [.3, -.5] },
      delight: { open: 1, heat: .85, pitch: -.05, lift: .1, smile: 1, arc: 1, hop: 1, mouth: .42, hands: 'cheer' },
    };
    const set3 = (a, x, y, z) => { a[0] = x; a[1] = y; a[2] = z; };
    // where the two hands float, in half its size from its middle: [left, right] as [x, y, z]
    const HANDS = {
      rest: (t, o) => { set3(o[0], -1.2, -.3 + .03 * Math.sin(t * 1.3), .27); set3(o[1], 1.2, -.3 + .03 * Math.sin(t * 1.3 + 1.7), .27); },
      work: (t, o) => { set3(o[0], .18 + .12 * Math.cos(t * 7), -.05 + .13 * Math.sin(t * 7), 1.13); set3(o[1], .9 - .12 * Math.cos(t * 7), -.02 - .13 * Math.sin(t * 7), .96); },
      cheer: (t, o) => { set3(o[0], -1.05, 1.05 + .08 * Math.sin(t * 9), .18); set3(o[1], 1.05, 1.05 + .08 * Math.sin(t * 9 + 1.5), .18); },
      // raised beside its head and tossing, one hand up as the other comes down: what they toss is the page's to draw
      juggle: (t, o) => { set3(o[0], -.98, .8 + .15 * Math.sin(t * 8.4), .3); set3(o[1], .98, .8 + .15 * Math.sin(t * 8.4 + Math.PI), .3); },
    };
    /** drive.ts pointAt: one hand reaches along (dx, dy) (y up); the other rests. */
    const pointAt = (t, dx, dy, o) => {
      const n = Math.hypot(dx, dy) || 1, x = (dx / n) * 1.85, y = (dy / n) * 1.85 + .15;
      if (dx >= 0) { set3(o[0], -1.18, -.3, .27); set3(o[1], x + .04 * Math.sin(t * 3), y, .32); } else { set3(o[0], x + .04 * Math.sin(t * 3), y, .32); set3(o[1], 1.18, -.3, .27); }
    };
    const G = 18, RATE = 8;
    // what the scene tells the driver this frame (reset each frame). `hands`: the hands placed by hand (a wind-up, a throw), with their own rate.
    const inp = { mood: 'idle', look: null, dir: 1, point: null, vx: 0, vy: 0, juggle: false, hands: null, rate: [11, 11], roll: 0, xh: [[0, 0, 0], [0, 0, 0]], xw: 0, noBlink: false };   // xh, xw: a pose the emotes and the sleep layer blend the hands toward, and how much; noBlink: drowsy or asleep, the lids are theirs
    const lookBuf = [0, 0], handBuf = [[0, 0, 0], [0, 0, 0]];
    const drv = (() => {
      const s = Object.assign({}, REST0, { wide: .5, lookX: 0, lookY: 0, blinkAt: 1 + Math.random() * 3, blink: 0, wob: 0, wobV: 0, hopY: 0, hopPh: 0, air: 0, airV: 0, poke: 0, flash: 0, sacAt: 0, sacX: 0, sacY: 0, phase: Math.random() * 20, lean: 0, leanY: 0, mouth: 0, hl: [-1.2, -.3, .27], hr: [1.2, -.3, .27] });
      const f = { time: 0, open: .9, look: [0, 0], smile: .2, droop: 0, arc: 0, mouth: 0, mouthWide: .5, heat: .1, breathe: 0, turn: 0, pitch: 0, roll: 0, lift: 0, hop: 0, squash: 0, hands: [[0, 0, 0], [0, 0, 0]], lid: 0, dim: 0, dx: 0, dy: 0, xsy: 0, glassP: 0, refl: 0, sl: 0 };
      const damp = (c, t, rate, dt) => (RM ? t : c + (t - c) * (1 - Math.exp(-rate * dt)));
      return {
        f,
        /** A glad hop in place and a moment of cheer. */ poke(sec) { s.poke = sec; s.wobV -= 3; },
        /** A jump (half-heights a second up): lands with a squash. */ hop(v) { if (!RM) s.airV = Math.max(s.airV, v); },
        /** Lands after a glide: a squash as big as the speed it arrived at (product px/s). */ land(px) { s.wobV -= clamp(px / 650, .35, 3); },
        /** A kick of the squash spring. */ wobble(v) { s.wobV += v; },
        flashHeat() { s.flash = 1; },
        get moving() { return s.air > 0 || s.airV !== 0 || Math.abs(s.wob) > .003 || Math.abs(s.wobV) > .02; },
        step(dt, time, inp) {
          const t = RM ? 0 : time + s.phase;
          let m = MOOD[inp.mood] || MOOD.idle;
          if (s.poke > 0) { m = MOOD.delight; s.poke -= dt; }
          for (let i = 0; i < KEYS.length; i++) {
            const k = KEYS[i], tg = k === 'yaw' ? (m.yaw || 0) * inp.dir + (inp.point ? .3 * (Math.sign(inp.point[0]) || 1) : 0) : m[k] != null ? m[k] : REST0[k];
            s[k] = damp(s[k], tg, k === 'heat' ? 3 : RATE, dt);
          }
          s.flash = Math.max(0, s.flash - dt * 2.5);
          s.mouth = damp(s.mouth, m.mouth || 0, 28, dt);
          s.wide = damp(s.wide, .5 + .5 * Math.sin(t * 6.3), 12, dt);
          // eyes: a blink now and then; they go where they are told, or wander
          if (inp.noBlink) s.blinkAt = time + 1;
          if (time > s.blinkAt) { s.blink = .16; s.blinkAt = time + 2.2 + Math.random() * 4; }
          s.blink = Math.max(0, s.blink - dt);
          if (time > s.sacAt) { const z = Math.random() < .35; s.sacX = z ? 0 : (Math.random() - .5) * 1.3; s.sacY = z ? 0 : (Math.random() - .5) * .6; s.sacAt = time + 1.4 + Math.random() * 3; }
          const aimed = inp.look || m.look || null;
          s.lookX = damp(s.lookX, aimed ? aimed[0] : RM ? 0 : s.sacX, 9, dt); s.lookY = damp(s.lookY, aimed ? aimed[1] : RM ? 0 : s.sacY, 9, dt);
          // body: a hop, and a spring that squashes and stretches it
          s.hopY = 0;
          if (s.hop > .02 && !RM) { const ph = (t * 1.45) % 1; s.hopY = 4 * ph * (1 - ph) * .6 * s.hop; if (ph < s.hopPh) s.wobV -= 2.4; s.hopPh = ph; }
          if (s.air > 0 || s.airV !== 0) {
            s.airV -= G * dt; s.air += s.airV * dt;
            if (s.air <= 0) { if (s.airV < -1) s.wobV -= clamp(-s.airV * .3, .4, 2); s.air = 0; s.airV = 0; }
          }
          s.wobV += (-90 * s.wob - 9 * s.wobV) * dt; s.wob += s.wobV * dt; if (RM) s.wob = s.wobV = 0;
          const speed = Math.hypot(inp.vx, inp.vy);
          s.lean = damp(s.lean, clamp(-inp.vx / 1100, -.4, .4), 10, dt);
          s.leanY = damp(s.leanY, clamp(inp.vy / 2600, -.16, .16), 10, dt);
          f.time = t;
          f.open = s.open * (1 - (s.blink > 0 ? Math.sin(Math.PI * (1 - s.blink / .16)) : 0));
          f.look[0] = s.lookX; f.look[1] = s.lookY;
          f.smile = s.smile; f.droop = s.droop; f.arc = s.arc; f.mouth = s.mouth; f.mouthWide = s.wide; f.breathe = s.breathe;
          f.heat = clamp(s.heat + s.flash * .45 + (inp.mood === 'working' ? Math.sin(t * 13) * .05 : 0), 0, 1);
          f.turn = s.yaw + s.lookX * .38 * (1 - Math.abs(s.yaw));
          f.pitch = s.pitch - s.lookY * .2 + s.leanY;
          f.roll = s.roll + s.lean + Math.sin(t * .7) * .02;
          f.hop = (s.hopY + s.air) * HU; f.lift = (s.lift + s.hopY + s.air) * HU;
          f.squash = clamp(s.wob, -.5, .5) + Math.min(.8, speed / 1800) * .8;
          // hands: they float where the pose puts them, a beat after the body
          const P2 = inp.hands || handBuf;
          if (!inp.hands) {
            if (inp.point) pointAt(t, inp.point[0], inp.point[1], handBuf); else HANDS[inp.juggle ? 'juggle' : m.hands](t, handBuf);
            if (inp.xw > .001) for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) handBuf[i][j] += (inp.xh[i][j] - handBuf[i][j]) * inp.xw;   // v4: toward an emote's or the sleeper's pose
          }
          for (let i = 0; i < 3; i++) { s.hl[i] = damp(s.hl[i], P2[0][i], inp.rate[0], dt); s.hr[i] = damp(s.hr[i], P2[1][i], inp.rate[1], dt); }
          set3(f.hands[0], s.hl[0] * HW, s.hl[1] * HU, s.hl[2] * HW); set3(f.hands[1], s.hr[0] * HW, s.hr[1] * HU, s.hr[2] * HW);
          return f;
        },
      };
    })();

    /* ---------------- live.ts: where it is, the glide, reactions, what it attends to ---------------- */
    const cr = { pos: M.point({ x: 0, y: 0 }), mode: 'rest', seat: 'home', px: 0, peak: 0, done: null, attend: null, attendUntil: 0, mood: 'idle', rx: 0, ry: 0 };
    const tmp = { x: 0, y: 0 }, tp = { x: 0, y: 0 };
    /** live.ts at(): the spot it stands on, on its perch's top edge (home: the middle, as the brief says; the piece: where it came in, all of it on). */
    function spot(o) {
      const E = cr.seat === 'piece' ? L.piece : L.home;
      o.x = cr.seat === 'piece' ? E.l + (E.w > 2 * MARGIN ? clamp(cr.px, MARGIN, E.w - MARGIN) : E.w / 2) : E.x; o.y = E.t;
      return o;
    }
    /** live.ts glideTo: the perch point goes there on one spring; the further, the slower (in the product's px). */
    function glideTo(seat, done) {
      if (seat === 'piece') cr.px = cr.pos.x.value - L.piece.l;   // place.ts seatFor: the spot nearest where it comes from, all of it on the edge
      cr.seat = seat; spot(tmp);
      if (RM) { cr.pos.set(tmp.x, tmp.y); cr.mode = 'rest'; if (done) done(); return; }   // (a trip under reduced motion is a fade in the product; here it never leaves)
      const dist = Math.hypot(tmp.x - cr.pos.x.value, tmp.y - cr.pos.y.value) / Z, response = clamp(.3 + dist / 2600, .3, .62);
      cr.pos.to(tmp.x, tmp.y, { response, damping: .86 }); cr.mode = 'glide'; cr.peak = 0; cr.done = done || null;
    }
    function stepCreature(dt) {
      spot(tmp);
      if (cr.mode === 'rest') { cr.pos.set(tmp.x, tmp.y); return; }   // at rest it follows its perch 1:1 (a resize)
      cr.pos.to(tmp.x, tmp.y); cr.pos.step(dt);
      cr.peak = Math.max(cr.peak, Math.hypot(cr.pos.x.velocity, cr.pos.y.velocity));
      if (cr.pos.settled(1.2)) {   // arrive: a squash as big as the speed it came in at
        cr.mode = 'rest'; cr.pos.set(tmp.x, tmp.y); drv.land(cr.peak / Z);
        // a soft press on the card it arrives over: the cushion of its hover (mass 2.5), mostly downward, a third of the glide's peak speed
        { const E = cr.seat === 'piece' ? L.piece : L.home, v = cr.peak * .35; HIT(tmp.x, E.t + 4, cr.pos.x.velocity * .25, v * .5, 2.5); }
        const d = cr.done; cr.done = null; if (d) d();
      }
    }
    /** live.ts runReact: a nod is a small hop; delight is a moment of cheer and a bigger hop. */
    const react = (kind) => { if (kind === 'nod') { if (RM) drv.flashHeat(); else drv.hop(3.2); } else if (kind === 'delight') { drv.poke(1.2); drv.hop(4.6); } };
    /** Its eyes go to what `fn` says is there (pane px), for `ms`. */
    const attend = (fn, ms) => { cr.attend = fn; cr.attendUntil = time + ms / 1000; };
    const atPiece = (o) => { o.x = L.piece.x; o.y = L.piece.cy; };
    const fx = () => cr.pos.x.value, fy = () => cr.pos.y.value - RISE;   // its middle, in the pane
    const fly = () => cr.mode !== 'rest' && Math.hypot(cr.pos.x.value - cr.rx, cr.pos.y.value - cr.ry) > 14 * Z;   // play.ts: on a trip, not a nod where it stands
    const palms = [[0, 0], [0, 0]];   // where its two hands are drawn (pane px): what a spark leaves from and lands in

    /* ---------------- play.ts: the sparks it juggles while Studio thinks ---------------- */
    const P = { list: [], on: false, t: 0, nodAt: 0, side: 1, trick: null, towerT: 0, steps: [], step: 0, held: false, rg: 0, back: 0 };
    const sparkEl = (d, head) => { const e = document.createElement('i'); e.className = head ? 'g2-s g2-s--head' : 'g2-s'; e.style.setProperty('--d', (d * Z).toFixed(1) + 'px'); layer.append(e); return e; };
    const put = (e, x, y, k, o) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; e.style.opacity = String(o); };
    /** Just over its head, and how far to each side a body with no hands would toss (the body's box, as play.ts reads it). */
    const over = { x: 0, y: 0, reach: 0 };
    const overHead = () => { over.x = cr.pos.x.value; over.y = cr.pos.y.value - STAND - 12 * Z; over.reach = Math.max(10 * Z, (2 * HW * U + 8 * Z) * .24); return over; };
    const gp = [0, 0];
    const grip = (sd, h) => { if (P.held) { const q = palms[sd < 0 ? 0 : 1]; gp[0] = q[0]; gp[1] = q[1]; } else { gp[0] = h.x + sd * h.reach; gp[1] = h.y; } return gp; };
    const nod = () => { if (P.t - P.nodAt > .9) { P.nodAt = P.t; react('nod'); } };
    const free = (b) => b.state === 'hold' || b.state === 'air';
    const springOf = (b, response, damping) => { b.p = M.point({ x: b.x, y: b.y, tx: b.x, ty: b.y, response, damping }); b.p.x.velocity = b.vx || 0; b.p.y.velocity = b.vy || 0; };
    const watchSpark = (b, ms) => attend((o) => { o.x = b.x; o.y = b.y; }, ms);

    function launch(b, h) {
      const m = MAN, high = b.high; b.high = false;
      const room = h.y - 24 * Z;   // play.ts: up to the rail's top; here the pane's
      let H = high ? Math.max(70 * Z, Math.min(240 * Z, room)) * Math.min(1, m.toss) : (30 + 9 * P.list.length) * m.toss * Z;
      // ponytail: play.ts lets a low toss go over the rail (nothing clips it there); the pane clips, so no toss goes over its top. With no room it holds.
      const top = b.y - m.size * Z;
      if (top < 5 * Z) { b.wait = .3; return; }
      H = Math.min(H, top);
      const to = grip(-b.side, h), fall = Math.max(6, H + (to[1] - b.y));
      b.vy = -Math.sqrt(2 * m.g * H); const T = -b.vy / m.g + Math.sqrt(2 * fall / m.g);
      b.vx = (to[0] - b.x) / T; b.state = 'air'; b.side = -b.side; b.watch = high;
      watchSpark(b, high ? T * 1000 + 200 : 260);
    }
    const high = () => { const b = P.list.find((x) => x.state === 'hold') || P.list.find(free); if (b) { b.high = true; P.say = 'high'; } };
    const skip = () => {
      const b = P.list.filter(free).pop();
      if (!b || !L.bars.length) return;
      b.state = 'skip'; b.path = [2, 1, 0]; b.leg = null; P.trick = 'skip'; P.say = 'skip'; watchSpark(b, 2600);   // the earlier answers, newest first
    };
    const tower = () => {
      if (P.list.filter(free).length < 2) { high(); return; }
      P.trick = 'tower'; P.towerT = 0; P.say = 'tower';
      P.list.forEach((b, i) => { if (free(b)) { b.state = 'stack'; springOf(b, .22 + .06 * i, .7); } });
    };
    const trip = () => {
      const g = ++P.rg; P.trick = 'trip'; P.say = 'trip';
      cr.mood = 'working';
      glideTo('piece', () => { if (g !== P.rg) return; attend(atPiece, 1600); P.back = time + 2.2; P.backG = g; });
    };

    function playFrame(dt) {
      P.t += dt;
      const m = MAN, h = overHead(), floor = L.home.t - 5 * Z, flying = fly();
      if (cr.mode === 'rest') { cr.rx = cr.pos.x.value; cr.ry = cr.pos.y.value; }
      if (P.back && time >= P.back) { const g = P.backG; P.back = 0; if (g === P.rg) glideTo('home', () => { if (g === P.rg) P.trick = null; }); }
      // it raises its hands while it has something in them or coming to them, and says where they are
      P.held = inp.juggle = !flying && P.list.some((b) => free(b) || b.state === 'stack' || b.state === 'back');
      if (RM) { P.list.forEach((b, i) => { const g = grip(b.side, h); b.x = g[0]; b.y = g[1] - i * 2; b.el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`; }); return; }   // no play: they are held
      if (!P.trick && !flying && P.step < P.steps.length && P.t > P.steps[P.step][0]) { const next = P.steps[P.step++][1]; (P.homed ? high : next)(); }   // once Studio writes, every trick is a toss in place
      if (P.trick === 'tower') {
        P.towerT += dt;
        if (P.towerT > 3) { P.trick = null; P.list.forEach((b, i) => { if (b.state === 'stack') { b.state = 'hold'; b.wait = .1 * i; } }); }
      }
      let k = 0;
      P.list.forEach((b, i) => {
        if (flying && (free(b) || b.state === 'stack' || b.state === 'trail')) {   // it is in the air: its sparks trail it
          if (b.state !== 'trail') { if (b.state === 'stack' && P.trick === 'tower') P.trick = null; b.state = 'trail'; springOf(b, .16 + .07 * i, .85); }
          b.p.to(h.x, h.y + 12 * Z); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value;
        }
        else if (b.state === 'trail') { b.state = 'back'; b.caught = false; }
        else if (b.state === 'hold') { const g = grip(b.side, h); b.x = g[0]; b.y = g[1]; b.wait -= dt; if (b.wait <= 0) launch(b, h); }
        else if (b.state === 'air') {
          b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.vy > 0 && b.y >= grip(b.side, h)[1]) { const g = grip(b.side, h); b.x = g[0]; b.y = g[1]; b.state = 'hold'; b.wait = .09 / m.pace; if (b.watch) nod(); }   // caught: it is in that hand
        } else if (b.state === 'stack') {   // balanced over its head: the higher, the more it sways, and more as it goes on
          const lean = Math.sin(P.towerT * 2.7 * m.pace) * (1 + P.towerT * 1.1) * m.sway * Z;
          b.p.to(h.x + lean * (k + 1), h.y + 4 * Z - k * (m.size + 3) * Z); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value; k++;
          if (k === 1) watchSpark(b, 300);
        } else if (b.state === 'skip') {   // from one earlier answer to the next, a low arc each: a ballistic hop (x even, y a parabola)
          if (!b.leg) {
            const j = b.path.shift(), chip = j == null ? null : L.bars[j];
            if (!chip) { b.state = 'back'; b.vx = b.vy = 0; springOf(b, .34, .85); b.caught = true; }
            else { const tx = chip.x, ty = chip.t - 3 * Z, d = Math.hypot(tx - b.x, ty - b.y) / Z; b.leg = { x0: b.x, y0: b.y, x1: tx, y1: ty, u: 0, dur: (.15 + d / 1500) / m.pace, h: (12 + d * .16) * Z, chip: j }; }
          }
          if (b.leg) {
            const Lg = b.leg; Lg.u = Math.min(1, Lg.u + dt / Lg.dur);
            b.x = Lg.x0 + (Lg.x1 - Lg.x0) * Lg.u; b.y = Lg.y0 + (Lg.y1 - Lg.y0) * Lg.u - 4 * Lg.h * Lg.u * (1 - Lg.u);
            if (Lg.u >= 1) {
              const el = lit[Lg.chip], bar = L.bars[Lg.chip]; el.setAttribute('data-on', ''); setTimeout(() => el.removeAttribute('data-on'), 420);
              // it touches the bar: the bar takes the velocity it had just before (the end of its arc: x even, y a parabola's slope)
              HIT(bar.x, bar.t + bar.h / 2, (Lg.x1 - Lg.x0) / Lg.dur, ((Lg.y1 - Lg.y0) + 4 * Lg.h) / Lg.dur, KIND.spark.mass);
              b.leg = null;
            }
          }
        } else if (b.state === 'loose') {   // batted: it falls, and bounces off the pane's sides and the home's edge, losing energy each time
          b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt;
          if (b.x < 6 * Z) { b.x = 6 * Z; b.vx = Math.abs(b.vx) * .6; } else if (b.x > L.W - 6 * Z) { b.x = L.W - 6 * Z; b.vx = -Math.abs(b.vx) * .6; }
          if (b.y < 6 * Z) { b.y = 6 * Z; b.vy = Math.abs(b.vy) * .5; }
          if (b.y > floor) {
            const vin = b.vy, vxin = b.vx; b.y = floor; b.vy = -Math.abs(b.vy) * .55; b.vx *= .8;
            if (vin > 60) HIT(b.x, L.home.t + 3, vxin, vin, .7);   // the edge takes the velocity just before the bounce (a settling micro-bounce does not count)
          }
          if (b.age > .95) { b.state = 'back'; springOf(b, .36, .8); b.caught = true; watchSpark(b, 700); }
        }
        if (b.state === 'back') {   // pulled back to its hands
          if (!b.p) springOf(b, .34, .85);
          const g = grip(b.side, h);
          b.p.to(g[0], g[1]); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value;
          if (Math.hypot(b.x - g[0], b.y - g[1]) < 5 * Z) { b.state = 'hold'; b.wait = .12; if (P.trick === 'skip') P.trick = null; if (b.caught) { b.caught = false; nod(); } }
        }
        b.el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`;
      });
    }
    /** The light of each juggled spark: far and dim up in the air, a tight pool as it skims a bar or the rail's edge. */
    const JUG = .42;
    function sparkLights(dt) {
      const h = overHead(), floor = L.home.t - 5 * Z;
      for (let i = 0; i < P.list.length; i++) {
        const b = P.list[i], Lg = b.leg; b.lv = Math.min(1, b.lv + dt / .16);   // comes in with the spark's own fade (160 ms)
        let z;
        if (b.state === 'skip') z = Lg ? clamp(12 + Math.hypot(Lg.x1 - b.x, Lg.y1 - b.y) * .5, 12, 70) : 16;
        else if (b.state === 'loose') z = clamp(12 + Math.max(0, floor - b.y) * .5, 12, 78);
        else if (b.state === 'air') z = 54 + 24 * clamp((h.y - b.y) / (140 * Z), 0, 1);
        else z = 60;
        lite(b.gl, b.x, b.y, z, JUG * b.lv, dt, 9);
      }
    }
    // the person can play too: a spark near the pointer is batted away (a tower topples), falls, bounces, and is pulled back
    pane.addEventListener('pointermove', (e) => {
      if (!P.on || RM) return;
      const r = pane.getBoundingClientRect(), ex = e.clientX - r.left - pane.clientLeft, ey = e.clientY - r.top - pane.clientTop;
      P.list.forEach((b) => {
        if (b.state === 'hold' || b.state === 'trail') return;
        const dx = b.x - ex, dy = b.y - ey, d = Math.hypot(dx, dy);
        if (d >= 30 * Z) return;
        const hit = (x, kx, ky) => { const q = 460 / Math.max(10, d / Z); x.state = 'loose'; x.age = 0; x.leg = null; x.vx = dx / Z * q * kx * Z + e.movementX * 16; x.vy = (dy / Z * q - 300 * ky) * Z + e.movementY * 16; };
        if (b.state === 'stack') { P.list.forEach((x, i) => { if (x.state === 'stack') hit(x, .6 + .5 * i, .5 + .4 * i); }); P.trick = null; }
        else { if (b.state === 'skip') P.trick = null; hit(b, 1, 1); }
        watchSpark(b, 900);
      });
    });
    const playApi = {
      /** A wait begins: the tricks come in turn as it grows (play.ts start, at Gather's pace). */
      start() {
        playApi.end();
        P.on = true; P.t = 0; P.nodAt = 0; P.trick = null; P.step = 0; P.back = 0; ++P.rg; P.say = null; P.homed = false;
        const pace = MAN.pace;
        P.steps = [[2.6 / pace, skip], [5 / pace, high], [7.2 / pace, tower], [10.4 / pace, trip]];
        for (let at = 16 / pace, n = 0; at < 95; at += 3.6 / pace, n++) P.steps.push([at, [high, skip, tower, n % 8 === 7 ? trip : high][n % 4]]);
      },
      /** One more in the air: a thought. It comes in at its hands, faded in. */
      add() {
        if (!P.on || P.list.length >= 3) return;
        const h = overHead(), e = sparkEl(MAN.size, true);
        P.side = -P.side;
        P.list.push({ el: e, x: h.x, y: h.y, vx: 0, vy: 0, side: P.side, state: 'hold', wait: .05 + .16 * P.list.length, age: 0, high: false, watch: false, caught: false, p: null, leg: null, path: [], gl: glow(), lv: 0 });
        e.style.transform = `translate3d(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px,0)`;
        e.animate({ opacity: [0, 1] }, { duration: RM ? 200 : 160 });
      },
      /** One leaves to be thrown at a piece: where it is now, and how it was moving. */
      take(o) {
        const b = P.list.pop();
        if (!b) { const h = overHead(); o.x = h.x; o.y = h.y + 20 * Z; o.vx = o.vy = 0; o.gl = null; return o; }
        o.gl = b.gl;   // its light goes with it
        if (b.state === 'skip' && P.trick === 'skip') P.trick = null;
        o.x = b.x; o.y = b.y; o.vx = b.state === 'air' ? b.vx : 0; o.vy = b.state === 'air' ? b.vy : 0;
        if (RM) b.el.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' }).onfinish = () => b.el.remove(); else b.el.remove();
        return o;
      },
      /** The wait is over: it pockets what it still has (each spark goes into it and is gone). */
      end() {
        ++P.rg; P.trick = null; P.back = 0; P.on = false; inp.juggle = P.held = false;
        const h = overHead(), ix = h.x, iy = h.y + 30 * Z;   // inside it, under the top of its head
        P.list.forEach((b, i) => {
          const e = b.el; retire(b.gl, b.x, b.y, ix, iy, i * .03, .2);
          e.animate([
            { transform: `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`, opacity: 1 },
            { transform: `translate3d(${ix.toFixed(1)}px,${iy.toFixed(1)}px,0) scale(.4)`, opacity: 0 },
          ], { duration: 200, delay: i * 30, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => e.remove();
        });
        P.list = [];
      },
    };

    /* ---------------- what is thrown, and what it leaves where it lands: each on its own physics, whatever the scene does ---------------- */
    let todayTiming = false;
    const shots = [];
    const mk = (cls, d) => { const e = document.createElement('i'); e.className = cls; e.style.setProperty('--d', (d * Z).toFixed(1) + 'px'); layer.append(e); return e; };
    const KIND = {   // ember.ts and play.ts, side by side: the sizes of the head and its three followers, today's pull and push, today's burst
      spark: { d: [MAN.size + 1, MAN.size - 2, MAN.size - 3, MAN.size - 4], cls: 'g2-s', response: .42, push: [120, -760], burst: .22, grow: 1.8, max: 1.8, lp: .4, mass: .8 },   // lp: its light's power; mass: soft glass, it gives gently
      ember: { d: [11, 7, 6, 5], cls: 'g2-e', response: .38, push: [90, -820], burst: .2, grow: 1.6, max: 1.6, lp: .46, mass: 1 },
    };
    /** Throws a spark or the ember from (x, y) to (tx, ty); `landed` runs as it touches. Returns what is in flight (its x and y are where it is). */
    function throwAt(kind, x, y, tx, ty, landed, from) {   // `from`: the juggled spark this was (take()), whose light it carries on
      const K = KIND[kind], els = K.d.map((d, i) => mk(i ? K.cls : `${K.cls} ${K.cls}--head`, d));
      const s = { kind, K, els, tx, ty, landed, t: 0, x, y, st: 'fly', today: todayTiming || RM, rm: RM, gl: from && from.gl ? from.gl : glow(RM ? 14 : 78), temp: 1, fade: 1, bx: tx, by: ty };
      if (RM) { els.forEach((e) => { e.style.opacity = '0'; }); s.st = 'land'; s.age = 0; bead(s, 0, 0); if (landed) landed(); shots.push(s); return s; }   // reduced motion: nothing flies; what lands fades in and out
      s.tails = [.5, .62, .76].map((response) => M.point({ x, y, tx: x, ty: y, damping: 1, response }));
      if (s.today) {   // ember.ts / play.ts throwSpark exactly: up and away, then pulled onto the target by a spring
        s.head = M.point({ x, y, tx, ty, damping: 1, response: K.response });
        s.head.x.push(Math.sign(x - tx || 1) * K.push[0] * Z); s.head.y.push(K.push[1] * Z);
        s.burst = M.spring({ value: 0, target: 0, response: K.burst, damping: 1 });
      } else {   // a projectile: true gravity (Gather's drops fall at MANNER.gather's g), an arc solved to reach the spot in T
        const d = Math.hypot(tx - x, ty - y); s.T = clamp(.42 + d / 1100, .5, .8); s.g = MAN.g;
        s.x0 = x; s.y0 = y; s.vx = (tx - x) / s.T; s.vy = (ty - y - .5 * s.g * s.T * s.T) / s.T;
      }
      shots.push(s);
      return s;
    }
    /** What lands stays: a bead of glass (a thought) or the ember, squashed by the hit along the way it came, then settling, cooling, fading. */
    function bead(s, ivx, ivy) {
      const sp = Math.hypot(ivx, ivy), e = document.createElement('i');
      e.className = 'g2-b'; e.style.setProperty('--d', (s.K.d[0] * Z).toFixed(1) + 'px');
      const cool = document.createElement('b'), hot = document.createElement('b');
      cool.style.background = s.kind === 'spark'
        ? `radial-gradient(circle at 34% 30%, rgba(255,255,255,.8) 0 9%, ${R[3]} 24%, ${R[2]} 62%, ${R[1]} 100%)`   // cold: clear, blue glass with the window in it
        : `radial-gradient(circle, ${R[3]} 0 22%, ${R[1]} 62%, ${R[0]} 100%)`;                                     // cold: a dull ember
      hot.className = s.kind === 'spark' ? 'g2-b__h--drop' : 'g2-b__h--ember';
      e.append(cool, hot); layer.insertBefore(e, layer.firstChild); s.bead = e; s.hot = hot;
      s.ang = Math.atan2(ivy, ivx);
      s.r = M.spring({ value: .85, target: 1.25, response: .3, damping: .36 }); s.r.push(4);   // it spreads as it hits, past where it rests, and rings: thick glass
      if (s.rm) s.r.set(1.15);
      s.e = M.spring({ value: 1 + clamp(sp / Z / 2000, 0, .45), target: 1, response: .26, damping: .32 });   // smeared along the way it came, then drawn back round
      s.so = 0; s.sv = sp * .22;   // and it slides a little that way, held back by the page (friction)
      s.merged = [false, false, false]; s.mergedAt = [0, 0, 0];
      if (s.kind === 'ember' && sp > 0) {   // fire sheds sparks as it hits: small, falling, gone in about half a second
        s.bits = [-.95, -.15, .7].map((a, i) => {
          const an = -Math.PI / 2 + a - Math.sign(ivx || 1) * .35, v = [300, 360, 240][i];
          return { el: mk('g2-s', 3.2), x: s.tx, y: s.ty, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: [.55, .7, .5][i] };
        });
      }
    }
    function stepShots(dt) {
      for (let n = shots.length - 1; n >= 0; n--) {
        const s = shots[n], K = s.K;
        s.t += dt;
        if (s.st === 'fly') {
          if (s.today) {
            s.head.to(s.tx, s.ty); s.head.step(dt); s.x = s.head.x.value; s.y = s.head.y.value;
            if (s.t > .12 && Math.hypot(s.tx - s.x, s.ty - s.y) < 7 * Z) { s.st = 'burst'; s.burst.to(1); HIT(s.tx, s.ty, s.head.x.velocity, s.head.y.velocity, K.mass); if (s.landed) s.landed(); }
            else if (s.t > K.max) { if (s.landed) s.landed(); s.st = 'gone'; }
          } else {
            const tt = Math.min(s.t, s.T);
            s.x = s.x0 + s.vx * tt; s.y = s.y0 + s.vy * tt + .5 * s.g * tt * tt;
            if (s.t >= s.T) {   // it hits: today's burst is the flash of the impact, and what it was stays
              s.st = 'land'; s.age = 0; s.burst = M.spring({ value: 0, target: 1, response: K.burst, damping: 1 });
              bead(s, s.vx, s.vy + s.g * s.T); HIT(s.tx, s.ty, s.vx, s.vy + s.g * s.T, K.mass); if (s.landed) s.landed();   // the card takes the spark's real velocity at contact
            }
          }
        } else if (s.st === 'burst') s.burst.step(dt);
        if (s.st === 'land') s.burst && s.burst.step(dt);
        const b = s.burst ? s.burst.value : 0;
        if (s.st === 'land') {   // what landed: settling, cooling, fading
          s.age += dt; s.r.step(dt); s.e.step(dt);
          s.so += s.sv * dt; s.sv *= Math.exp(-dt / .05);
          const bx = s.tx + Math.cos(s.ang) * s.so, by = s.ty + Math.sin(s.ang) * s.so, a = s.age;
          const temp = s.rm ? .6 : Math.exp(-a / .5), fade = s.rm ? smooth(0, .25, a) * (1 - smooth(1.7, 2.2, a)) : 1 - smooth(1.5, 2.3, a);
          s.temp = temp; s.fade = fade; s.bx = bx; s.by = by;
          const r = s.r.value, el = s.e.value, ang = s.ang.toFixed(3);
          s.bead.style.transform = `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0) rotate(${ang}rad) scale(${(r * el).toFixed(3)},${(r / el).toFixed(3)}) rotate(${-ang}rad)`;
          s.bead.style.opacity = fade.toFixed(3); s.hot.style.opacity = temp.toFixed(3);
          if (!s.rm) for (let i = 0; i < 3; i++) {   // the three followers come in a beat behind and run into it, each a little kick
            const p = s.tails[i]; p.to(bx, by); p.step(dt);
            if (!s.merged[i] && Math.hypot(p.x.value - bx, p.y.value - by) < 4 * Z) { s.merged[i] = true; s.mergedAt[i] = a; s.r.push(1.6 - .3 * i); }
            const m = s.merged[i] ? clamp(1 - (a - s.mergedAt[i]) / .12, 0, 1) : 1;
            put(s.els[i + 1], p.x.value, p.y.value, .6 + .4 * m, (.55 - .17 * i) * m * fade);
          }
          if (s.bits) s.bits.forEach((q) => {
            q.vy += MAN.g * .45 * dt; const dr = Math.exp(-1.6 * dt); q.vx *= dr; q.vy *= dr; q.x += q.vx * dt; q.y += q.vy * dt;
            put(q.el, q.x, q.y, 1 - .5 * smooth(0, q.life, a), 1 - smooth(.12, q.life, a));
          });
          if (!s.rm) put(s.els[0], bx, by, 1 + K.grow * b, 1 - b);   // the flash
          if (a > (s.rm ? 2.25 : 2.35)) s.st = 'gone';
        } else if (s.st !== 'gone') {
          const hx = s.x, hy = s.y;
          for (let i = 0; i < 3; i++) { const p = s.tails[i]; p.to(hx, hy); p.step(dt); put(s.els[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); }
          put(s.els[0], hx, hy, 1 + K.grow * b, 1 - b);
          if (s.st === 'burst' && s.burst.settled()) s.st = 'gone';
        }
        // its light: a soft wash grows as it comes (z falls with the distance left), a tight pool where it hits, then the pool cools and fades with the bead
        if (s.st === 'fly') lite(s.gl, s.x, s.y, clamp(14 + Math.hypot(s.tx - s.x, s.ty - s.y) * .5, 14, 78), K.lp, dt);
        else if (s.st === 'land') { warm(s.gl, s.temp); lite(s.gl, s.bx, s.by, 14 + 14 * Math.pow(1 - s.temp, .7), K.lp * (.15 + .85 * s.temp) * s.fade, dt, 10, 16); }   // tight at contact, then it opens as it cools
        else if (s.st === 'burst') lite(s.gl, s.x, s.y, 14, K.lp * clamp(1 - s.burst.value, 0, 1), dt, 10, 16);   // today's timing: the landing vanishes, and its light with it
        if (s.st === 'gone') { retire(s.gl, s.gl.x, s.gl.y, s.gl.x, s.gl.y, 0, .12); s.els.forEach((e) => e.remove()); if (s.bead) s.bead.remove(); if (s.bits) s.bits.forEach((q) => q.el.remove()); shots.splice(n, 1); }
      }
    }

    /* ---------------- the body drawn from the frame (floating.ts draw, stage.ts draw) ---------------- */
    let bob = 0, sxB = 1, syB = 1;
    function drawBody(f) {
      const t = f.time;
      bob = Math.sin(t * .6 * TAU) * .07 * HU * (1 - .7 * f.breathe) * (1 - .95 * f.sl);
      const syB0 = 1 + clamp(f.squash, -.5, .8) * .14 * (.35 + 1.6) + Math.sin(t * (f.breathe > .5 ? 1.5 : 2.4)) * (.01 + .024 * f.breathe) * (1 - f.sl);
      syB = syB0 * (1 + f.xsy); sxB = 1 / Math.sqrt(syB);   // v4: a stretch, a sag, a dome: its height is scaled, its width keeps the volume
      f.lift += 1.04 * syB0 * f.xsy;                        // and its underside stays where it was (the hands and the shadow follow f.lift too)
      bodyG.scale.set(sxB, syB, sxB); bodyG.position.y = f.lift + bob; bodyG.rotation.set(f.pitch, 0, f.roll);
      obj.rotation.y = f.turn; obj.position.set(cr.pos.x.value + f.dx, -cr.pos.y.value + RISE - f.dy, 0);
      const ct = Math.cos(f.turn), st_ = Math.sin(f.turn);
      for (let i = 0; i < 2; i++) {
        const h = f.hands[i], side = i === 0 ? -1 : 1, H_ = hands[i];
        H_.g.position.set(h[0], h[1] + f.lift + bob * .6, h[2]);
        H_.g.rotation.z = side * Math.atan2(h[1] / HU + .1, side * h[0] / HW) * .8;
        H_.g.scale.x = 1 + Math.max(0, side * h[0] / HW - 1.25) * 1.1;   // Gather's hands stretch toward what they reach for
        H_.mesh.renderOrder = -h[0] * st_ + h[2] * ct > 0 ? 6 : 3;
        palms[i][0] = obj.position.x + U * (h[0] * ct + h[2] * st_); palms[i][1] = -(obj.position.y + U * (h[1] + f.lift + bob * .6));
        const u = H_.mesh.material.uniforms; u.uHeat.value = f.heat; u.uSpread.value = lerp(.22, .5, f.heat) / .19; if (u.uDim) u.uDim.value = f.dim;
      }
      const bu = (today ? bodyToday : bodyFrost).uniforms;
      if (bu.uRipT) { rip.t += stepDt; bu.uRipT.value = rip.t; bu.uRipA.value = rip.t < 3 ? rip.a : 0; bu.uDim.value = f.dim; }
      bu.uHeat.value = f.heat; bu.uSpread.value = today ? lerp(1.05, 2.7, Math.pow(f.heat, 1.5)) : lerp(.95, 1.9, Math.pow(f.heat, 1.5));   // frosted: the heart stays a heart
      F.lid = f.lid; F.dim = f.dim; F.open = f.open; F.lx = f.look[0]; F.ly = f.look[1]; F.arc = f.arc; F.droop = f.droop; F.mouth = f.mouth; F.wide = f.mouthWide; F.smile = f.smile; F.heat = f.heat;
      if (F.heat > .8) F.dark = true; else if (F.heat < .72) F.dark = false;
      paintFace();
    }
    function drawStage(f) {
      const cx = obj.position.x, cy = obj.position.y + (f.lift + bob) * U, r = f.roll;
      if (!today) {   // the frost layer follows the body's outline (its squash and its roll), in the pane's y-down px
        const m00 = Math.cos(r) * sxB, m01 = -Math.sin(r) * syB, m10 = Math.sin(r) * sxB, m11 = Math.cos(r) * syB;
        frost.style.transform = `matrix(${m00.toFixed(4)},${(-m10).toFixed(4)},${(-m01).toFixed(4)},${m11.toFixed(4)},${(cx - FROST_W / 2).toFixed(2)},${(-cy - FROST_H / 2).toFixed(2)})`;
      }
      const bottom = cy - 1.04 * syB * U, bodyW = 2 * U * sxB;
      for (const E of edges) {   // a contact shadow on each edge, there only while the body is over that edge and near it
        const A = E.name === 'piece' ? L.piece : L.home, ay = -A.t, hgt = Math.max(0, bottom - ay - GAP), on = smooth(A.l - 30, A.l + 10, cx) * (1 - smooth(A.r - 10, A.r + 30, cx));
        const k = on * Math.exp(-hgt / 60) * (bottom > ay - 8 ? 1 : 0), x = clamp(cx, A.l + 30, A.r - 30);
        E.shadow.visible = k > .01; E.shadow.position.set(x, ay - 3, 0); E.shadow.scale.set(bodyW * 1.15 * (1 + hgt / 260), 13 * (1 + hgt / 300), 1);
        E.shadow.material.opacity = .5 * k * (today ? 1 : .8);
        E.caustic.visible = !today && k > .01; E.caustic.position.set(x + 9, ay - 2, 0); E.caustic.scale.set(bodyW * .55, 9, 1); E.caustic.material.opacity = .2 * k * (1 - .5 * f.heat);
        const fl = Math.max(f.heat * f.heat * .45, f.refl * .5);
        E.floor.visible = k > .01 && (f.heat > .15 || f.refl > .02); E.floor.position.set(x, ay - 2, 0); E.floor.scale.set(bodyW * (1.6 + f.heat), 22, 1); E.floor.material.opacity = fl * k;
      }
      // the glass's own glow lights what is under it: faint at rest (frosted), up to .8 hot; z is its height over the edge it hovers above, so a hop widens and dims it
      { const A = cr.seat === 'piece' ? L.piece : L.home, hgt = Math.abs(bottom + A.t), heatP = clamp((f.heat - .12) / .88, 0, 1);
        lite(glass, cx, -lerp(cy, bottom, .55), 20 + Math.max(GAP * .6, hgt), (.1 + .7 * Math.pow(heatP, 1.3)) * (1 - .6 * f.dim) + f.glassP, stepDt, 6, 12);
        // v4 reflection: its glow seen in the rail under it, a second small pool right on the edge, shimmering a little
        lite(reflL, cx + 3 * Math.sin(time * 3.1) * clamp(f.refl * 3, 0, 1), A.t + 4, 17, f.refl, stepDt, 8, 10); }
      halo.position.set(cx, cy, -100); halo.scale.setScalar(BODY_PX * 2.3); halo.material.opacity = f.heat * f.heat * .26; halo.visible = f.heat > .2;
      const hot = clamp((f.heat - .6) / .4, 0, 1), kk = 2.1 / 2.2;
      heatSparks.visible = hot > 0 && !RM;
      if (heatSparks.visible) {
        const t = f.time;
        for (let i = 0; i < N_SPARK; i++) {
          const ph = (t * .55 + i / N_SPARK + hash(i) * .4) % 1, a = hot * smooth(0, .15, ph) * (1 - smooth(.6, 1, ph));
          sparkPos[i * 3] = obj.position.x + Math.sin(i * 12.9 + t * 1.3) * .4 * (.25 + ph) * kk * U; sparkPos[i * 3 + 1] = obj.position.y + (HU * .95 + f.lift + ph * 1.5 * kk) * U; sparkPos[i * 3 + 2] = 200;
          sparkCol[i * 3] = sparkC.r * a; sparkCol[i * 3 + 1] = sparkC.g * a; sparkCol[i * 3 + 2] = sparkC.b * a;
        }
        sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.color.needsUpdate = true;
      }
    }

    /* ---------------- scenes ---------------- */
    let time = 0, st = 0, stPrev = 0, capText = '';
    const at = (x) => stPrev < x && st >= x;
    const cap = (t) => { if (t !== capText) { capText = t; api.caption(t); } };
    const NUM = ['one thought', 'two thoughts', 'three thoughts'];
    const TRICK = { skip: 'a spark skips across the earlier answers', high: 'one thrown high, watched, caught with a nod', tower: 'a tower over its head, swaying more and more', trip: 'a longer wait: a trip to the Bookings page, sparks trailing' };
    const rest2 = [[-1.2, -.3, .27], [1.2, -.3, .27]];

    const REST = {
      name: 'rest', len: 1e9,
      start() { cr.mood = 'idle'; this.next = 2.5 + Math.random() * 2; cap('At rest: breathing, blinking, glancing about'); },
      update() {
        if (RM || st < this.next) return;
        // its fidget, from today's own: a glance off to one side, and the glass gives a little jiggle
        const side = Math.random() < .5 ? -1 : 1, gx = fx() + side * 260, gy = fy() + (Math.random() - .6) * 120;
        attend((o) => { o.x = gx; o.y = gy; }, 1000); drv.wobble(1.3);
        this.next = st + 5.5 + Math.random() * 3;
      },
      canYield() { return true; }, leave() {},
    };

    const THINK = {
      name: 'think', len: 13, kind: 'short',
      start(again) {
        this.kind = again && this.kind === 'short' ? 'long' : 'short';   // a short wait; left to loop, a longer one next (where the fourth trick, the trip, comes), in turn
        const long = this.kind === 'long';
        this.len = long ? 18.5 : 13; this.write = long ? 15 : 9; this.n = 0; this.said = null;
        cr.mood = 'working'; playApi.start();
        cap(long ? 'Thinking, a longer wait' : 'Thinking');
      },
      update() {
        for (let i = 0; i < 3; i++) if (at(.5 + i * 2.7)) { playApi.add(); this.n = i + 1; cap('Thinking: ' + NUM[i] + ' so far'); }
        if (P.say && !RM) { cap(`Thinking, ${NUM[Math.max(0, this.n - 1)]} so far: ${TRICK[P.say]}`); P.say = null; }
        if (at(this.write)) { P.homed = true; cap('Studio starts writing: it throws what it was playing with'); }
        for (let i = 0; i < 3; i++) if (at(this.write + i * .35)) {   // brief-view.ts: THROW_MS apart, each at its piece, and it looks at the piece
          const from = playApi.take({}), to = thoughtSpot(i, {});
          attend(atPiece, 1500);
          throwAt('spark', from.x, from.y, to.x, to.y, i === 2 ? () => { if (cur === THINK) cap('Studio starts writing: each one stays where it lands, cools and fades'); } : null, from);
        }
        if (at(this.write + 1.9)) { playApi.end(); cr.mood = 'idle'; }   // the writing is over: what is left is pocketed, and it is calm
        if (at(this.len - 1.3)) cap('Calm again');
      },
      canYield() { return cr.mode !== 'glide'; },
      leave() { playApi.end(); cr.mood = 'idle'; if (cr.seat !== 'home') glideTo('home'); },
    };

    const MOVE = {
      name: 'move', len: 7,
      start() { this.ph = 0; this.tl = 0; cap(RM ? 'Trip to the Bookings page (reduced motion: it stays home and looks)' : 'Trip to the Bookings page'); },
      update() {
        if (RM) { attend(atPiece, 500); return; }
        if (this.ph === 0 && at(.35)) {   // live.ts work(): its mood is working, and it glides there on one spring
          this.ph = 1; cr.mood = 'working';
          glideTo('piece', () => { this.ph = 2; this.tl = st; attend(atPiece, 1600); cap('On the Bookings page: a look, and a little nod'); });
        } else if (this.ph === 2) {
          const u = st - this.tl;
          if (at(this.tl + .55)) react('nod');
          if (u > (pending && pending !== 'move' ? .9 : 2.2)) {
            this.ph = 3; cr.mood = 'idle'; cap('Back home');
            glideTo('home', () => { this.ph = 4; this.tl = st; cap('Home again'); });
          }
        } else if (this.ph === 4 && st >= this.len && st - this.tl > .6) { st = stPrev = 0; measure(); this.start(); }
      },
      canYield() { return RM || (this.ph === 0) || this.ph === 4; }, leave() {},
    };

    const SHOOT = {
      name: 'shoot', len: 7,
      start() { this.ph = 0; this.shot = null; cap('The shot: it winds up'); },
      update() {
        const sp = shotSpot(tp), dx = (sp.x - fx()) / Z, dy = (fy() - sp.y) / Z;
        if (RM) {   // the key pose: reaching toward the spot; what lands fades in and out
          inp.point = [Math.max(dx, 40), dy];
          if (at(1.2)) { throwAt('ember', palms[1][0], palms[1][1], sp.x, sp.y, () => react('delight')); cap('It lands: the ember stays a moment, cools and fades'); }
          if (at(4.6)) cap('The shot: a pause before the next one');
          return;
        }
        if (this.ph < 3 || (this.ph === 4 && st < 3.2)) attend((o) => { shotSpot(o); }, 300);   // the spot, then the ember all the way (below), then what it left
        if (at(.25)) { this.ph = 1; drv.wobble(-1.5); }                             // anticipation: it squats a little, and the hand goes back
        if (this.ph === 1) { inp.hands = handBuf2; set3(handBuf2[0], -1.2, -.3, .27); set3(handBuf2[1], .82, -.55, -.25); inp.rate[1] = 18; inp.roll = .07; }
        if (at(.47)) { this.ph = 2; drv.wobble(1.9); }                              // the throw: the hand snaps up and out toward the spot
        if (this.ph === 2 || this.ph === 3) {
          inp.hands = handBuf2; pointAt(drv.f.time, Math.max(dx, 40), dy, handBuf2); inp.rate[1] = this.ph === 2 ? 34 : 11; inp.roll = this.ph === 2 ? -.05 : 0;
        }
        if (at(.53)) {   // it lets go from the hand, and watches it all the way
          this.ph = 3; cap('The shot: in flight, watched all the way');
          const s = this.shot = throwAt('ember', palms[1][0], palms[1][1], sp.x, sp.y, () => {
            if (cur !== SHOOT) return;
            this.ph = 4; react('delight'); cap('It lands: the ember stays a moment, settles, cools and fades');
          });
          attend((o) => { o.x = s.x; o.y = s.y; }, 1400);
        }
        if (this.ph === 3 && st > 1.05) inp.hands = null;   // the follow-through ends: the hand comes home on its own
        if (at(4.6)) cap('The shot: a pause before the next one');
        if (st >= this.len) { st = stPrev = 0; measure(); this.start(); }
      },
      canYield() { return RM || st < .25 || st > .6; }, leave() {},
    };
    /* ================= v4: left alone =================
       Three small layers sit over the v3 driver, and none of them touches a scene:
         XE  what an emote asks of the body this frame (additive deviations; scaled by the emote's gain EM.k, so it can be let go of at any moment)
         XS  what drowsy, asleep and waking ask (additive; they ride the sleep spring and the drowse level, which are smooth by construction)
         XF  the two eased into one (applyX): each channel follows its target at its own rate, so no start, end or interruption ever pops.
       Values are in the driver's own units: xsy a fraction of its height, lift in half-heights, pitch/roll/yaw in rad, dx/dy in px (dy down). */
    const NEAR = 230;                                          // px from its middle: a pointer this close wakes it, and counts as company
    const ptr = { x: 0, y: 0, has: false, t: -9 };
    const nearPtr = () => ptr.has && Math.hypot(ptr.x - fx(), ptr.y - fy()) < NEAR;
    const movingPtr = () => ptr.has && time - ptr.t < .7;
    const atPtr = (o) => { if (ptr.has) { o.x = ptr.x; o.y = ptr.y; } else { o.x = fx(); o.y = fy() - 10; } };

    const KX = ['dx', 'dy', 'xsy', 'yaw', 'pitch', 'roll', 'lift', 'heat', 'mouth', 'smile', 'open', 'arc', 'glassP', 'refl', 'dim'];
    const RX = [25, 25, 30, 100, 22, 60, 30, 18, 22, 12, 20, 14, 12, 12, 10];   // how fast each channel follows its target (1/s)
    const mkX = () => { const o = { lid: 0 }; for (let i = 0; i < KX.length; i++) o[KX[i]] = 0; return o; };
    const XE = mkX(), XS = mkX(), XF = mkX();
    const zero = (o) => { for (let i = 0; i < KX.length; i++) o[KX[i]] = 0; o.lid = 0; };
    const HE = [[0, 0, 0], [0, 0, 0]], HS = [[0, 0, 0], [0, 0, 0]]; let wE = 0, wS = 0;   // the hands' pose and how much of it, from an emote and from the sleep layer
    const REST_H = [[-1.2, -.3, .27], [1.2, -.3, .27]];
    const SAG = [[-1.12, -.5, .27], [1.12, -.5, .27]], TUCK = [[-.98, -.2, .38], [.98, -.2, .38]];
    const pose = (H, lx, ly, lz, rx, ry, rz) => { set3(H[0], lx, ly, lz); set3(H[1], rx, ry, rz); };
    const ripple = (x, y, z, a) => { rip.o.set(x, y, z); rip.t = 0; rip.a = a; };   // a ring runs out over the glass from (x, y, z) in the body's own space
    const spotBelow = (o) => { const E = cr.seat === 'piece' ? L.piece : L.home; o.x = fx(); o.y = E.t + 150; };

    /* ---------------- the emotes ----------------
       step(dt, t, v) writes XE and the hand pose (HE, wE) and returns true when it is over. `t` is its own clock (dt scaled by v.speed), v its variant:
       dir (+-1), size (.82 to 1.18), speed (.86 to 1.14), kind (which of its variants). cancel() may end it by itself (true) or take part in letting go. */
    const STRETCH = (() => {   // it grows tall and thin (the volume is kept), holds a beat, drops back with a jiggle
      const sp = fine(.36, .7); let i = 0, sc = null;
      return {
        id: 'stretch', w: 2.2, kinds: 3, cap: (v) => (v.kind === 2 ? 'it stretches in two goes, a small one then the big one' : v.kind === 1 ? 'it stretches tall, leaning, and drops back with a jiggle' : 'it stretches tall, holds it, and drops back with a jiggle'),
        start(v) { sp.set(0); i = 0; sc = v.kind === 2 ? [[.1, .4, .26, .55], [.55, 0, .3, .5], [1, 1, .38, .7], [2, 0, .34, .3]] : [[.16, 1, .38, .72], [1.3, 0, .34, .3]]; },
        step(dt, t, v) {
          while (i < sc.length && t >= sc[i][0]) { sp.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
          sp.step(dt);
          const e = sp.value, hold = v.kind === 2 ? env(t, 1.15, .25, .65, .3) : env(t, .5, .2, .6, .2), tremor = .012 * Math.sin(t * TAU * 9) * hold;
          XE.xsy = .3 * v.size * e - .05 * env(t, 0, .1, .05, .12);   // a small crouch first, then up; the drop overshoots below rest: a squash and a jiggle
          XE.lift = .1 * clamp(e, 0, 1.3);                            // up on tiptoe
          XE.roll = (v.kind === 1 ? -v.dir * .1 * clamp(e, 0, 1.2) : 0) + tremor; XE.dx = v.kind === 1 ? v.dir * 5 * clamp(e, 0, 1) : 0;
          XE.lid = .95 * hold; XE.mouth = .3 * hold; XE.smile = .5 * hold; XE.heat = .14 * hold;
          wE = v.kind === 2 ? env(t, .85, .3, .85, .35) : env(t, .06, .3, .95, .35);
          pose(HE, -1.12, 1.05 + .04 * Math.sin(t * 7), .3, 1.12, 1.05 + .04 * Math.sin(t * 7 + 1.4), .3);   // arms up and out, a V
          return t > (v.kind === 2 ? 3 : 2.4);
        },
      };
    })();

    const SHIVER = (() => {   // a ripple runs over its glass like a chill, the glow flickers once
      let a = false, b = false;
      return {
        id: 'shiver', w: 2.5, kinds: 2, cap: () => 'a chill runs over its glass, and its glow flickers once',
        start() { a = b = false; },
        step(dt, t, v) {
          if (!a && t > .1) { a = true; ripple(0, .95, .3, 1); drv.wobble(-.8); }
          if (v.kind === 1 && !b && t > .62) { b = true; ripple(.2, .9, .3, .85); drv.wobble(-.5); }
          const d = Math.exp(-Math.max(0, t - .05) * 1.8) * smooth(0, .06, t);
          XE.roll = .05 * v.size * Math.sin(t * TAU * 13) * d; XE.dx = 1.6 * Math.sin(t * TAU * 17 + .6) * d;
          XE.xsy = .02 * Math.sin(t * TAU * 19) * d - .03 * env(t, 0, .1, 1, .4);
          XE.heat = .4 * pulse(t, .44, .04, .22) - .09 * pulse(t, .28, .03, .12);   // it dims a hair, then flickers once
          XE.glassP = .3 * pulse(t, .44, .04, .22);
          XE.lid = .4 * env(t, .04, .1, 1.1, .4); XE.mouth = .1 * env(t, .08, .1, 1, .3); XE.smile = -.35 * env(t, .06, .1, 1.1, .4);
          wE = env(t, 0, .12, 1.1, .4);
          const jx = .03 * Math.sin(t * TAU * 15) * d, jy = .04 * Math.sin(t * TAU * 18 + 1) * d;
          pose(HE, -.7 + jx, -.1 + jy, .62, .7 - jx, -.1 - jy, .62);           // the hands pulled in close, trembling
          return t > 2;
        },
      };
    })();

    const SPIN = (() => {   // a happy pirouette: a hop, hands flung out and trailing, settling with a wobble
      const y = fine(.8, .55); let turns = 1, dir = 1, go = false, tgt = 0, wrapped = false;
      return {
        id: 'spin', w: 1.1, kinds: 3, cap: (v) => (v.kind === 2 ? 'a double pirouette, hands trailing' : 'a happy pirouette, hands trailing'),
        start(v) { turns = v.kind === 2 ? 2 : 1; dir = v.dir; go = false; wrapped = false; tgt = TAU * turns * dir; y.set(0); y.to(-dir * .38, .3, .6); },
        cancel() { go = true; y.to(tgt, .38, .8); return true; },   // let go of a spin by finishing the turn quickly, never by unwinding it
        step(dt, t, v) {
          if (!go && t >= .4) { go = true; y.to(tgt, (turns === 2 ? 1.1 : .8) / v.speed, .55); drv.hop(3.4); drv.wobble(1); }
          y.step(dt);
          const w = y.velocity, lag = clamp(w * .055, -1.1, 1.1), fl = 1.5 + .3 * Math.min(1, Math.abs(w) / 8), e = env(t, .3, .2, 1.5, .5);
          XE.yaw = y.value; XE.roll = -dir * .06 * Math.min(1, Math.abs(w) / 10);
          XE.arc = .95 * e; XE.smile = .8 * e; XE.mouth = .3 * e; XE.heat = .3 * e; XE.glassP = .15 * e;
          wE = env(t, .1, .25, 1.7, .4);
          const c = Math.cos(-lag), s = Math.sin(-lag);   // arms out, turned back by `lag` about the body's own up: they trail the spin
          set3(HE[0], -fl * c + .1 * s, .3, fl * s + .1 * c); set3(HE[1], fl * c + .1 * s, .3, -fl * s + .1 * c);
          if (go && t > .8 && Math.abs(y.value - tgt) < .02 && Math.abs(y.velocity) < .15 || t > 3.4) { y.set(0); XF.yaw = 0; XE.yaw = 0; return true; }   // a whole turn is the same pose: back to 0 with nothing to see
          return false;
        },
      };
    })();

    const HUM = (() => {   // it bobs to a little rhythm, hands swaying, a soft glow on each beat
      const PAT = [[2, 1, 1, 2, 1, 1], [2, 1, 1.4, 1, 2, 1], [1, 2, 1, 2, 1, 2]], T0 = .45, B0 = .4, hit = [false, false, false, false, false, false]; let pat = PAT[0];
      return {
        id: 'hum', w: 1.8, kinds: 3, cap: (v) => (v.kind === 0 ? 'it hums in three, swaying' : v.kind === 1 ? 'it hums in four, bobbing' : 'it hums, nodding on the off beats'),
        start(v) { pat = PAT[v.kind]; hit.fill(false); },
        step(dt, t, v) {
          let beat = 0;
          for (let k = 0; k < 6; k++) { const tk = B0 + k * T0; if (!hit[k] && t >= tk) { hit[k] = true; drv.wobble(-pat[k] * 3); } beat += pat[k] * .5 * pulse(t, tk, .03, .17); }
          const e = env(t, .2, .3, 6 * T0 - .1, .5), ph = (t - B0) / T0 * Math.PI, sw = Math.sin(ph);
          XE.roll = -.085 * sw * e * (v.kind === 0 ? 1.3 : .8); XE.dx = 4 * Math.sin(ph + .6) * e;
          XE.heat = .08 * e + .24 * beat; XE.glassP = .06 * e + .3 * beat; XE.dy = 5 * beat * e;   // each beat: a dip, a glow
          if (v.kind === 1) XE.arc = .9 * e; else XE.lid = .9 * e;
          XE.mouth = (.13 + .12 * beat) * e; XE.smile = .6 * e;
          wE = e; pose(HE, -1.2 + .12 * sw, -.1 + .34 * Math.max(0, sw), .3, 1.2 + .12 * sw, -.1 + .34 * Math.max(0, -sw), .3);
          return t > B0 + 6 * T0 + .5;
        },
      };
    })();

    const REFLECT = (() => {   // it leans down to look at its own glow in the rail under it, and smiles
      const lean = fine(.42, .7); let i = 0, sc = null, bump = false;
      return {
        id: 'reflect', w: 1.6, kinds: 3, cap: () => 'it leans down to look at its own glow on the rail, and smiles',
        start(v) {
          lean.set(0); i = 0; bump = false;
          sc = v.kind === 1 ? [[.1, 1, .42, .7], [1.5, .12, .3, .55], [2, 1.05, .4, .55], [3.1, 0, .5, .7]] : [[.1, 1, .42, .7], [2.8, 0, .5, .7]];
          attend(spotBelow, (v.kind === 1 ? 3.6 : 3.2) / v.speed * 1000);
        },
        step(dt, t, v) {
          while (i < sc.length && t >= sc[i][0]) { lean.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
          lean.step(dt);
          const l = lean.value, lc = clamp(l, 0, 1.1);
          XE.pitch = .5 * l; XE.dy = 9 * l; XE.lift = -.05 * l; XE.xsy = -.045 * l;
          if (v.kind === 2) XE.roll = .07 * Math.sin(t * 3.4) * clamp(l, 0, 1);
          const R = .85 * smooth(.35, .9, t) * (1 - smooth(2.6, 3.3, t)) * (v.kind === 1 ? .4 + .6 * lc : 1) * (1 + .07 * Math.sin(t * 7.3));
          XE.refl = R; XE.glassP = .18 * R; XE.heat = .16 * R / .85;
          XE.smile = .9 * smooth(.75, 1.2, t) * (1 - smooth(2.7, 3.3, t)); XE.arc = .7 * env(t, 1.4, .3, 1, .4); XE.open = .1 * l;
          if (!bump && t > 1) { bump = true; drv.wobble(1.1); ripple(0, -.85, .4, .55); }
          wE = env(t, .35, .3, 2.1, .4);
          if (v.kind === 0) pose(HE, -1.2, -.3, .27, .6, -1.45 + .05 * Math.sin(t * 3), .38);   // one hand points at it
          else pose(HE, -.62, -1.25, .55, .62, -1.25, .55);                                      // both cup toward it
          return t > (v.kind === 1 ? 3.7 : 3.3);
        },
      };
    })();

    const PEEK = (() => {   // pointer-aware: it leans toward the pointer, eyes wide, a ripple through the glass, eases back
      const lean = fine(.32, .62); let dir = 1, i = 0, sc = null, rp = false, tx = 0, ty = 0;
      const look = (o) => { if (ptr.has && time - ptr.t < 2.5) { o.x = ptr.x; o.y = ptr.y; } else { o.x = tx; o.y = ty; } };
      return {
        id: 'peek', w: 2.5, kinds: 3, aware: true, cap: (v) => (ptr.has ? 'it peeks toward the pointer' : 'it peeks to one side'),
        start(v) {
          if (ptr.has && Math.abs(ptr.x - fx()) > 30) { dir = Math.sign(ptr.x - fx()); tx = ptr.x; ty = ptr.y; } else { dir = v.dir; tx = fx() + dir * 280; ty = fy() - 20 - rnd(0, 70); }
          lean.set(0); i = 0; rp = false;
          sc = v.kind === 2 ? [[.1, 1, .3, .6], [.95, .25, .3, .6], [1.4, 1.1, .3, .55], [2.2, 0, .42, .55]] : v.kind === 1 ? [[.5, 1, .34, .5], [1.9, 0, .42, .55]] : [[.12, 1, .3, .6], [1.6, 0, .42, .55]];
          attend(look, 2900 / v.speed);
        },
        step(dt, t, v) {
          while (i < sc.length && t >= sc[i][0]) { lean.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
          lean.step(dt);
          const l = lean.value, duck = v.kind === 1 ? env(t, 0, .22, .2, .3) : 0;   // kind 1 ducks first, then rises over the edge
          if (!rp && t > (v.kind === 1 ? .6 : .26)) { rp = true; ripple(dir * .8, .1, .55, .75); }
          XE.roll = -dir * .17 * l * v.size; XE.yaw = dir * .38 * l; XE.dx = dir * 15 * l * v.size; XE.pitch = .06 * l;
          XE.lift = (v.kind === 1 ? .2 : .1) * l; XE.xsy = .04 * l - .11 * duck; XE.dy = 4 * duck;
          XE.open = .22 * l; XE.mouth = .12 * smooth(.25, .5, t) * (1 - smooth(1.5, 1.8, t)); XE.smile = .6 * smooth(1.7, 2.2, t);
          wE = env(t, .2, .3, 1.3, .4);
          pose(HE, REST_H[0][0], REST_H[0][1], REST_H[0][2], REST_H[1][0], REST_H[1][1], REST_H[1][2]);
          set3(HE[dir > 0 ? 1 : 0], 1.3 * dir, .1 + .3 * clamp(l, 0, 1), .3);   // the hand on its side of the peek lifts
          return t > (v.kind === 2 ? 2.9 : 2.5);
        },
      };
    })();

    /** A spark it tosses to itself: real gravity (MAN.g), caught, bounced once off its head (or the rail), caught, pocketed. It lights the rail as it passes. */
    const SPARKE = (() => {
      const hk = [fine(.22, .45), fine(.22, .45)], G = MAN.g;
      const PLANS = [[[0, 88], [2, 40], [1, 50]], [[0, 88], [3, 50], [0, 45]], [[0, 88], [1, 60], [2, 40], [0, 50]]];   // [where it goes (0 left hand, 1 right, 2 head, 3 rail), apex above the end points in product px]
      let b = null, plan = PLANS[0], pi = 0, ph = 'wind', wait = 0, tDone = 99, lastT = 0, sz = 1, hd = 1, firstCatch = true;
      const headY = () => -(obj.position.y + (drv.f.lift + bob) * U) - 1.04 * syB * U;   // the top of its head, pane px
      const floorY = () => (cr.seat === 'piece' ? L.piece.t : L.home.t) - 5 * Z;
      const spk = (o) => { if (b) { o.x = b.x; o.y = b.y; } };
      function leg() {
        const s = plan[pi++];
        if (!s) { pocket(); return; }
        const k = s[0]; let tx, ty;
        if (k < 2) { tx = palms[k][0]; ty = palms[k][1] - 3 * Z; } else if (k === 2) { tx = fx() + hd * 7 * Z; ty = headY() - 6 * Z; } else { tx = palms[0][0] - 20 * Z; ty = floorY(); }
        const H = b.y - (Math.min(b.y, ty) - s[1] * Z * sz);
        b.vy = -Math.sqrt(2 * G * H);
        const T = (-b.vy + Math.sqrt(b.vy * b.vy + 2 * G * (ty - b.y))) / G;
        b.vx = (tx - b.x) / T; b.state = 'air'; b.kind = k;
        attend(spk, T * 1000 + 250);
      }
      function pocket() {
        const ix = fx(), iy = fy() - 6 * Z, e = b.el, x = b.x, y = b.y;
        retire(b.g, x, y, ix, iy, 0, .22);
        e.animate([{ transform: `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`, opacity: 1 }, { transform: `translate3d(${ix.toFixed(1)}px,${iy.toFixed(1)}px,0) scale(.4)`, opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = () => e.remove();
        drv.flashHeat(); drv.wobble(.8); b = null; tDone = lastT; ph = 'end';
      }
      return {
        get b() { return b; }, id: 'spark', w: 1.3, kinds: 3, cap: (v) => (v.kind === 1 ? 'it tosses a spark to itself, catches it, bounces it off the rail' : v.kind === 2 ? 'it juggles one spark across, bounces it off its head, catches it' : 'it tosses a spark to itself, catches it, bounces it off its head'),
        start(v) { sz = v.size; hd = v.dir; plan = PLANS[v.kind]; pi = 0; ph = 'wind'; wait = 0; tDone = 99; b = null; firstCatch = true; hk[0].set(0); hk[1].set(0); },
        cancel() { if (b) pocket(); return false; },
        end() { if (b) pocket(); },
        step(dt, t) {
          lastT = t; hk[0].step(dt); hk[1].step(dt);
          if (ph === 'wind' && !b && t >= .1) {   // a drop of glass forms in its right hand
            b = { el: sparkEl(MAN.size, true), g: glow(), x: palms[1][0], y: palms[1][1] - 3 * Z, vx: 0, vy: 0, state: 'hold', hand: 1, kind: 1, lv: 0 };
            b.el.animate({ opacity: [0, 1] }, { duration: 200 });
          }
          if (ph === 'wind' && b && t >= .42) { ph = 'run'; hk[1].push(15); drv.wobble(1.1); leg(); }
          if (b) {
            b.lv = Math.min(1, b.lv + dt / .16);
            if (b.state === 'hold') {
              b.x = palms[b.hand][0]; b.y = palms[b.hand][1] - 3 * Z;
              if (ph === 'run') { wait -= dt; if (wait <= 0) { hk[b.hand].push(15); leg(); } }
            } else if (b.state === 'air') {
              b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
              const k = b.kind;
              if (k < 2 && b.vy > 0 && b.y >= palms[k][1] - 3 * Z) {   // caught: the hand gives (a dip), a little nod, a flash of glow
                b.state = 'hold'; b.hand = k; wait = .26; b.vx = b.vy = 0; hk[k].push(-12); drv.wobble(-.7); if (firstCatch) { firstCatch = false; drv.flashHeat(); }
              } else if (k === 2 && b.vy > 0 && b.y >= headY() - 6 * Z) {   // off its head: the head dips, a ripple, and up it goes again
                b.y = headY() - 6 * Z; drv.wobble(-1.7); ripple(0, 1, .2, .55); leg();
              } else if (k === 3 && b.vy > 0 && b.y >= floorY()) {          // off the rail: it takes the spark's real velocity
                b.y = floorY(); HIT(b.x, (cr.seat === 'piece' ? L.piece : L.home).t + 3, b.vx, b.vy, .7); leg();
              }
            }
            if (b) {
              b.el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`;
              lite(b.g, b.x, b.y, clamp(16 + .45 * Math.max(0, L.home.t - b.y), 14, 78), .42 * b.lv, dt, 9);   // far and faint up high, a tight pool as it skims the rail
              XE.roll = clamp((b.x - fx()) / (3 * U), -1, 1) * -.04;
            }
          }
          XE.heat = .1 * (b ? 1 : 0); XE.smile = .5 * (b ? 1 : 0); XE.mouth = .1 * (b ? 1 : 0);
          wE = smooth(0, .3, t) * (1 - smooth(tDone + .05, tDone + .5, t));
          pose(HE, -.98, .74 + hk[0].value + .04 * Math.sin(t * 4), .3, .98, .74 + hk[1].value + .04 * Math.sin(t * 4 + 2), .3);
          return ph === 'end' && t > tDone + .55 || t > 9;
        },
      };
    })();

    const EMOTES = [STRETCH, SPARKE, PEEK, SHIVER, SPIN, HUM, REFLECT];   // the Next emote button goes through them in this order
    const EM = { cur: null, t: 0, k: 1, kT: 1, v: { dir: 1, size: 1, speed: 1, kind: 0 }, hist: [] };
    const man = { want: false, i: -1 };
    /** The picker: by weight (big ones are rarer); never the one just done, never one of the last floor(n/2); and a pointer near and moving brings the peek. */
    function pickEmote() {
      const n = EMOTES.length, recent = EM.hist.slice(-Math.floor(n / 2)), last = EM.hist[EM.hist.length - 1];
      if (movingPtr() && Math.hypot(ptr.x - fx(), ptr.y - fy()) < 420 && !EM.hist.slice(-2).includes(PEEK)) return PEEK;
      const pool = EMOTES.filter((e) => !recent.includes(e)); let r = Math.random() * pool.reduce((a, e) => a + e.w, 0);
      for (const e of pool) { r -= e.w; if (r <= 0) return e; }
      return pool[pool.length - 1];
    }
    function emoteStart(e, how) {
      const v = EM.v; v.dir = sgn(); v.size = rnd(.82, 1.18); v.speed = rnd(.86, 1.14); v.kind = (Math.random() * e.kinds) | 0;
      EM.cur = e; EM.t = 0; EM.k = 1; EM.kT = 1; EM.hist.push(e); if (EM.hist.length > 8) EM.hist.shift();
      e.start(v); cap(how + ': ' + e.cap(v));
    }
    const emoteDone = () => { if (EM.cur.end) EM.cur.end(); EM.cur = null; EM.k = EM.kT = 1; };
    function emoteAbort() { const e = EM.cur; if (!e || EM.kT === 0) return; if (e.cancel && e.cancel()) return; EM.kT = 0; }
    function emoteStep(dt) {
      zero(XE); wE = 0;
      const e = EM.cur; if (!e) return;
      EM.k += (EM.kT - EM.k) * (1 - Math.exp(-11 * dt)); EM.t += dt * EM.v.speed;
      if (EM.kT === 0 && EM.k < .04) { emoteDone(); zero(XE); wE = 0; return; }
      if (e.step(dt, EM.t, EM.v)) emoteDone();
    }

    /* ---------------- drowsy, asleep, waking ----------------
       Zs.mode: awake > drowsy > asleep > waking > awake. The shape of sleep rides one spring (Zs.slp: 0 awake, 1 a low dome; waking drives it back
       underdamped, so it overshoots and jiggles), the drowse level (Zs.dr) is eased. Reduced motion: no events, no spring, the still pose, a short fade. */
    const Zs = { mode: 'awake', t: 0, slp: fine(.5, .5), slT: 0, slr: 0, slc: 0, dr: 0, ph: 0, wk: 'full', why: '', done: null, fl: false, lk: false, lk2: false,
      b0: -9, blinkAt: .7, yawnAt: 1.5, nodAt: 3.4, dk: -1, d0: 0, dreamAt: 3, lastDk: -1 };
    const START_H = [[-1.32, .62, .25], [1.32, .62, .25]], MOUTH_H = [.16, -.26, 1.22];
    function startDrowsy() {
      Zs.mode = 'drowsy'; Zs.t = 0; Zs.b0 = -9; Zs.blinkAt = .6; Zs.yawnAt = 1.3 + rnd(-.1, .2); Zs.nodAt = 3.5; Zs.dk = -1;
      cap('Getting drowsy: the glow dims, slow blinks');
    }
    function fallAsleep() {
      Zs.mode = 'asleep'; Zs.t = 0; Zs.slT = 1; Zs.slp.to(1, 1.25, .55); Zs.ph = Math.PI * .45; Zs.dk = -1; Zs.lastDk = -1; Zs.dreamAt = rnd(2.8, 4);
      cap('Asleep (move the pointer over it to wake it)');
    }
    function asleepNow() { Zs.mode = 'asleep'; Zs.t = 0; Zs.slT = 1; Zs.dk = -1; cap('Asleep (move the pointer over it to wake it)'); }
    function wake(why, done) {
      const m = Zs.mode;
      if (m === 'waking') { if (done) Zs.done = done; return; }
      if (m !== 'drowsy' && m !== 'asleep') { if (done) done(); return; }
      Zs.wk = m === 'asleep' ? 'full' : 'start'; Zs.why = why; Zs.mode = 'waking'; Zs.t = 0; Zs.done = done || null; Zs.fl = Zs.lk = Zs.lk2 = false; Zs.dk = -1; Zs.slT = 0;
      if (Zs.wk === 'full') Zs.slp.to(0, .5, .4); else Zs.slp.to(0, .4, .8);
      cap(RM ? 'Waking up' : Zs.wk === 'full' ? 'Waking up: a shudder, a spring back, two blinks, a look' : 'Startled awake: a little embarrassed');
    }
    function endWake() { Zs.mode = 'awake'; Zs.t = 0; Zs.dk = -1; const d = Zs.done; Zs.done = null; if (d) d(); if (cur === ALONE && !pending && !man.want) cap(lad.manual ? 'Next emote: calm (press for the next one)' : 'Left alone: calm'); }
    const blinkAt = (t, t0) => env(t, t0, .08, .03, .12);   // a quick blink: down in .08 s, up in .12 s

    function sleepStep(dt) {
      zero(XS); wS = 0;
      const m = Zs.mode, S = XS;
      if (m !== 'awake') Zs.t += dt;
      Zs.slp.step(dt);
      if (RM) Zs.slr += (Zs.slT - Zs.slr) * (1 - Math.exp(-7 * dt));
      const sl = RM ? Zs.slr : Zs.slp.value, slc = clamp(sl, 0, 1), t = Zs.t;
      Zs.slc = slc;
      const rate = m === 'drowsy' ? 1.1 : m === 'asleep' ? 2 : m === 'waking' && Zs.wk === 'start' ? 7 : 3;
      Zs.dr += ((m === 'drowsy' || m === 'asleep' ? 1 : 0) - Zs.dr) * (1 - Math.exp(-(RM ? 7 : rate) * dt));
      const dr = Zs.dr;
      if (m === 'awake' && dr < .002 && Math.abs(sl) < .002) { Zs.dr = 0; return; }
      // what drowse and sleep do to the body: it sags, the glow dims, the glass goes dull; asleep it is a low dome that has sunk toward the rail
      S.xsy += -.06 * dr * (1 - slc) - .2 * sl; S.lift += -.3 * sl; S.heat += -.1 * dr - .03 * slc; S.dim += clamp(.4 * dr * (1 - slc) + .95 * slc, 0, 1);
      const sag = dr * (1 - slc) * .6;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] = SAG[i][j] + (TUCK[i][j] - SAG[i][j]) * slc;   // hands lower, then tuck against its sides
      wS = Math.max(slc, sag);
      if (m !== 'awake') { inp.rate[0] = inp.rate[1] = 6; }
      if (m === 'drowsy') drowsyEvents(t, S); else if (m === 'asleep') asleepEvents(t, dt, S); else if (m === 'waking') wakeEvents(t, S);
    }
    function drowsyEvents(t, S) {
      let lid = .36 * Zs.dr;                       // eyes half shut
      if (t >= Zs.blinkAt) { Zs.b0 = Zs.blinkAt; Zs.blinkAt = t + rnd(3, 4.2); }   // a slow, heavy blink every few seconds
      lid = Math.max(lid, env(t, Zs.b0, .5, .25, .45));
      const y = t - Zs.yawnAt;
      if (y > 0 && y < 2.4) {   // one big slow yawn: the mouth opens wide, it stretches tall, then sinks; a hand comes up to cover it
        const open = env(y, 0, .8, .6, .7), tall = smooth(0, .8, y) * (1 - smooth(1.4, 2.1, y)), sink = smooth(1.5, 2.1, y) * (1 - smooth(2.1, 2.4, y));
        S.mouth += 1.1 * open; S.xsy += .08 * tall - .05 * sink; S.pitch += -.12 * tall; S.lift += .03 * tall; lid = Math.max(lid, .95 * env(y, .1, .4, 1.3, .5));
        const hnd = env(y, .45, .35, .9, .4);
        for (let j = 0; j < 3; j++) HS[1][j] += (MOUTH_H[j] - HS[1][j]) * hnd;
        wS = Math.max(wS, .9 * hnd);
      }
      const n = t - Zs.nodAt;
      if (n > 0 && n < 1.6) {   // it nods off: forward and down, slowly; then a jerk back, eyes wide
        const sagN = smooth(0, .9, n) * (1 - smooth(1, 1.1, n));
        S.pitch += .3 * sagN; S.dy += 4 * sagN; S.lift += -.04 * sagN; lid = Math.max(lid, .9 * sagN); S.open += .2 * env(n, 1.08, .05, .15, .3);
      }
      S.lid = Math.max(S.lid, lid);
    }
    function asleepEvents(t, dt, S) {
      S.lid = Math.max(S.lid, RM ? 1 : smooth(0, .8, t));   // eyes closed, as arcs
      if (RM) return;
      Zs.ph += dt * TAU / (4.5 * (1 + .05 * Math.sin(time * .37)));   // a slow deep breath, about 4.5 s
      const b = .5 - .5 * Math.cos(Zs.ph), a = smooth(.7, 2.2, t);
      S.xsy += .05 * (b - .5) * a; S.lift += .03 * (b - .5) * a; S.heat += .04 * b * a; S.glassP += .035 * b * a;
      if (Zs.dk < 0 && t >= Zs.dreamAt) {   // a small dream moment every 6 to 10 s, never the same twice running
        let k = (Math.random() * 3) | 0; if (k === Zs.lastDk) k = (k + 1 + ((Math.random() * 2) | 0)) % 3;
        Zs.dk = Zs.lastDk = k; Zs.d0 = t; Zs.dreamAt = t + rnd(6, 10);
        cap(k === 0 ? 'Asleep: a dream, a soft glow' : k === 1 ? 'Asleep: a twitch' : 'Asleep: a murmur of light');
        if (k === 0) ripple(0, -.2, .8, .55); else if (k === 1) { drv.wobble(1.1); }
      }
      if (Zs.dk >= 0) {
        const d = t - Zs.d0;
        if (Zs.dk === 0) { const e = env(d, 0, .55, .25, .95); S.heat += .34 * e; S.glassP += .3 * e; S.smile += .4 * e; if (d > 1.9) Zs.dk = -1; }
        else if (Zs.dk === 1) {
          const q = Math.exp(-d * 9) * Math.sin(d * TAU * 7) + .5 * Math.exp(-Math.max(0, d - .45) * 10) * Math.sin(Math.max(0, d - .45) * TAU * 8) * (d > .45 ? 1 : 0);
          S.roll += .07 * q; S.xsy += .03 * q; HS[1][1] += .2 * q; HS[1][0] += .05 * q; S.heat += .06 * Math.exp(-d * 6); if (d > 1.2) Zs.dk = -1;
        } else {
          S.heat += .2 * pulse(d, 0, .05, .25) + .24 * pulse(d, .55, .05, .3); S.glassP += .15 * pulse(d, 0, .05, .25) + .18 * pulse(d, .55, .05, .3);
          S.mouth += .14 * env(d, .05, .2, .8, .4); S.smile += .3 * env(d, .05, .2, .8, .4); if (d > 1.7) Zs.dk = -1;
        }
        if (Zs.dk < 0) cap('Asleep (move the pointer over it to wake it)');
      }
    }
    function wakeEvents(t, S) {
      if (RM) { if (t > .6) endWake(); return; }
      if (Zs.wk === 'full') {
        // a jiggle shudder; the dome springs back to shape past it and settles (the sleep spring, underdamped); two blinks; a look at the pointer
        S.roll += .1 * Math.exp(-t * 6.5) * Math.sin(t * TAU * 11); S.xsy += .035 * Math.exp(-t * 7) * Math.sin(t * TAU * 14 + 1);
        S.heat += .3 * env(t, .3, .12, .1, .7);
        S.lid = Math.max(S.lid, 1 - smooth(.5, .82, t), blinkAt(t, 1.05), blinkAt(t, 1.4));
        S.smile += .4 * env(t, 1.6, .4, .5, .5);
        if (!Zs.lk && t >= 1.5 && Zs.why === 'pointer') { Zs.lk = true; attend(atPtr, 1500); }   // woken by the pointer: it looks at it
        if (t > (Zs.why === 'pointer' ? 2.5 : 1.75)) endWake();                                  // woken by a button or a scene: it is off as soon as it is awake
      } else {
        // from drowsy: a start (a hop, eyes wide, a flash of warmth, hands up), a look at the pointer, then a sheepish glance away
        if (!Zs.fl) { Zs.fl = true; drv.hop(2.8); drv.wobble(1.1); drv.flashHeat(); }
        S.open += .28 * env(t, 0, .05, .25, .5); S.roll += .06 * Math.exp(-t * 7) * Math.sin(t * TAU * 9);
        const e = env(t, 0, .08, .2, .45);
        for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] += (START_H[i][j] - HS[i][j]) * e;
        wS = Math.max(wS, e);
        S.smile += .5 * env(t, .6, .3, .8, .5); S.mouth += .08 * env(t, .6, .3, .6, .4);
        if (!Zs.lk && t >= .2) { Zs.lk = true; if (Zs.why === 'pointer') attend(atPtr, 600); }
        if (!Zs.lk2 && t >= .85) { Zs.lk2 = true; const sd = sgn(), gx = fx() + sd * 240, gy = fy() + 70; attend((o) => { o.x = gx; o.y = gy; }, 700); }
        if (t > 1.9) endWake();
      }
    }

    /* the layers, eased into the driver's frame */
    function applyX(f, dt) {
      const k = EM.cur ? EM.k : 0;
      for (let i = 0; i < KX.length; i++) { const key = KX[i]; XF[key] += (XE[key] * k + XS[key] - XF[key]) * (1 - Math.exp(-(RM ? 7 : RX[i]) * dt)); }
      XF.lid += (Math.max(XE.lid * k, XS.lid) - XF.lid) * (1 - Math.exp(-(RM ? 7 : 28) * dt));
      f.dx = XF.dx; f.dy = XF.dy; f.xsy = XF.xsy; f.turn += XF.yaw; f.pitch += XF.pitch; f.roll += XF.roll; f.lift += XF.lift;
      f.heat = clamp(f.heat + XF.heat, 0, 1); f.mouth = clamp(f.mouth + XF.mouth, 0, 1.2); f.smile += XF.smile; f.open = Math.max(0, f.open * (1 + XF.open)); f.arc += XF.arc;
      f.mouthWide = lerp(f.mouthWide, .6, smooth(0, .3, XF.mouth));   // an open mouth is not the talking wobble
      f.lid = XF.lid; f.dim = clamp(XF.dim, 0, 1); f.glassP = XF.glassP; f.refl = XF.refl; f.sl = Zs.slc;
    }
    function mergeHands() {   // the hands follow an emote, or the sleeper, whichever is asking more
      const e = EM.cur ? wE * EM.k : 0, H = e >= wS ? HE : HS;
      inp.xw = Math.max(e, wS);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) inp.xh[i][j] = H[i][j];
    }

    /* ---------------- the pointer, the button and the ladder ---------------- */
    function pointer(x, y) {
      if (x == null || y == null) { ptr.has = false; return; }
      ptr.x = x; ptr.y = y; ptr.has = true; ptr.t = time;
      if (!nearPtr()) return;
      const m = Zs.mode;
      if (m === 'drowsy' || m === 'asleep') wake('pointer', cur === ALONE && !lad.manual ? ladPlan : null);
      else if (m === 'awake' && cur === ALONE && !leaving && !lad.manual && !RM) lad.drowsyAt = st - lad.t0 + 20.5 + rnd(-.3, .5);   // company: the wait for drowsiness starts over (the emotes go on, and a peek wins)
    }
    function nextEmote() {
      if (RM) { cap('Reduced motion: no emotes'); return; }
      man.want = true;
      if (cur !== ALONE || leaving || (pending && pending !== 'alone')) { ALONE.manualStart = true; pending = 'alone'; } else lad.manual = true;
    }
    const lad = { manual: false, again: false, t0: 0, left: 0, nextAt: 3, gap: [4.5, 5.5], drowsyAt: 20.5, glanceAt: 1, em: false };
    /** The plan of one wait: 3 or 4 emotes 4.5 to 7 s apart, drowsy at about 21 s (prototype clock); the product's clock is in the report. */
    function ladPlan() {
      lad.t0 = st; const n = Math.random() < .5 ? 3 : 4;
      lad.left = RM ? 0 : n; lad.gap = n === 4 ? [4.5, 5.5] : [5, 7]; lad.nextAt = rnd(2.8, 3.6);
      lad.drowsyAt = RM ? 8 : 20.5 + rnd(-.3, .5); lad.glanceAt = time + rnd(1, 1.8);
    }
    const ALONE = {
      name: 'alone', len: 1e9, manualStart: false,
      start() { lad.manual = ALONE.manualStart; ALONE.manualStart = false; lad.again = false; lad.em = false; ladPlan(); cap(lad.manual ? 'Next emote: press for each one' : 'Left alone: calm (breathing, blinking, a look at the pointer)'); },
      update() {
        const lt = st - lad.t0, awake = Zs.mode === 'awake', sleeper = Zs.mode === 'drowsy' || Zs.mode === 'asleep';
        if (pending && pending !== 'alone') { if (sleeper) wake('scene'); else emoteAbort(); return; }   // another scene was chosen: it wakes first (or lets go of its emote), then goes on
        if (lad.again) { lad.again = false; lad.manual = false; man.want = false; emoteAbort(); wake('again', ladPlan); }
        if (man.want) {
          if (EM.cur) emoteAbort();
          else if (sleeper) wake('button');
          else if (awake) { man.want = false; man.i = (man.i + 1) % EMOTES.length; emoteStart(EMOTES[man.i], 'Next emote'); lad.em = true; return; }
        }
        if (!lad.manual && awake && !EM.cur) {
          if (lad.left > 0 && lt >= lad.nextAt) { lad.left--; lad.nextAt = lt + rnd(lad.gap[0], lad.gap[1]); emoteStart(pickEmote(), 'Left alone'); lad.em = true; return; }
          if (lt >= lad.drowsyAt) { if (RM) asleepNow(); else startDrowsy(); }
        }
        if (Zs.mode === 'drowsy' && Zs.t >= 5) fallAsleep();
        if (!RM && awake && !EM.cur && time >= lad.glanceAt) {   // calm: today's two fidgets, a glance or a small hop
          lad.glanceAt = time + rnd(2.2, 3.6);
          if (Math.random() < .55) { const sd = sgn(), gx = fx() + sd * 260, gy = fy() + (Math.random() - .6) * 120; attend((o) => { o.x = gx; o.y = gy; }, 1000); drv.wobble(1.3); } else react('nod');
        }
        if (lad.em && !EM.cur && awake) { lad.em = false; cap(lad.manual ? 'Next emote: calm (press for the next one)' : 'Left alone: calm'); }
      },
      canYield() { return Zs.mode === 'awake' && !EM.cur; },
      leave() { emoteAbort(); },
    };

    const handBuf2 = [[0, 0, 0], [0, 0, 0]];
    const SCENES = { rest: REST, think: THINK, move: MOVE, shoot: SHOOT, alone: ALONE };
    let cur = REST, pending = null, leaving = false;

    /* ---------------- the loop ---------------- */
    let last = 0;
    measure();
    spot(tmp); cr.pos.set(tmp.x, tmp.y); cr.rx = tmp.x; cr.ry = tmp.y;
    cur.start();
    function frame(now) {
      requestAnimationFrame(frame);
      const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60; last = now;
      if (!(dt > 0) || window.__gather2.hold) return;
      tick(dt);
    }
    function tick(dt, skipRender) {   // one frame; the checks step it by hand (no render for the steps in between)
      if (dirty) measure();
      time += dt; stPrev = st; st += dt;
      // what the scene asks of the driver is set again each frame
      inp.hands = null; inp.rate[0] = inp.rate[1] = 11; inp.roll = 0; inp.point = null; inp.xw = 0; inp.noBlink = Zs.mode !== 'awake';
      if (pending && pending !== cur.name && !leaving && cur.canYield()) { cur.leave(); leaving = true; }
      else if (pending === cur.name && !leaving) pending = null;
      // a new scene starts once it is home and still (whatever was in flight lands on its own)
      if (leaving && cr.mode === 'rest' && cr.seat === 'home') { cur = SCENES[pending] || cur; pending = null; leaving = false; st = stPrev = 0; measure(); cur.start(); }
      if (!leaving) { cur.update(dt); if (cur !== MOVE && cur !== SHOOT && st >= cur.len) { st = stPrev = 0; measure(); cur.start(true); } }
      stepCreature(dt);
      if (P.on) playFrame(dt);
      emoteStep(dt); sleepStep(dt); mergeHands();
      // live.ts attention: what it attends to, else its mood's look, else it glances about
      inp.look = null;
      if (cr.attend && time < cr.attendUntil) { cr.attend(tp); const sc = 200 * Z; lookBuf[0] = clamp((tp.x - fx()) / sc, -1, 1); lookBuf[1] = clamp((fy() - tp.y) / sc, -1, 1); inp.look = lookBuf; } else cr.attend = null;
      if (!inp.look) {   // v4: nothing to attend to: a drowsy or sleeping body looks down at nothing; an awake one glances at a pointer that has just moved
        if (Zs.mode === 'drowsy' || Zs.mode === 'asleep') { lookBuf[0] = 0; lookBuf[1] = -.25; inp.look = lookBuf; }
        else if (ptr.has && time - ptr.t < 1.5 && Zs.mode === 'awake') { const sc = 200 * Z; lookBuf[0] = clamp((ptr.x - fx()) / sc, -1, 1); lookBuf[1] = clamp((fy() - ptr.y) / sc, -1, 1); inp.look = lookBuf; }
      }
      inp.mood = cr.mood; inp.vx = cr.mode === 'glide' ? cr.pos.x.velocity / Z : 0; inp.vy = cr.mode === 'glide' ? cr.pos.y.velocity / Z : 0;
      const f = drv.step(dt, time, inp);
      applyX(f, dt);
      f.roll += inp.roll ? (shootRoll = shootRoll + (inp.roll - shootRoll) * (1 - Math.exp(-14 * dt))) : (shootRoll *= Math.exp(-10 * dt));
      if (cr.mode === 'rest') f.lift = Math.min(f.lift, Math.max(0, (cr.seat === 'piece' ? L.piece.t : L.home.t) - FOOT) / U);   // live.ts: a hop never lifts it above its room
      drawBody(f);
      stepShots(dt);
      stepDt = dt; drawStage(f);
      sparkLights(dt); stepFading(dt);
      if (!skipRender) renderer.render(scene, cam);
    }
    let shootRoll = 0;
    requestAnimationFrame(frame);

    api.extra("Today's glass", (on) => {
      today = on;
      bodyMesh.material = on ? bodyToday : bodyFrost;
      hands.forEach((h) => { h.mesh.material = on ? h.todayM : h.frostM; });
      frost.style.display = on ? 'none' : '';
      painted.fill(-9);
    });
    api.extra("Today's timing", (on) => { todayTiming = on; });
    api.extra('Next emote', () => nextEmote());

    // for the headless check: the scene's clock, and a hold so a screenshot shows the frame it asked for
    window.__gather2 = { glows: allGlow, glass, get st() { return st; }, get scene() { return cur.name; }, get kind() { return THINK.kind; }, cr, P, shots, hold: false, get f() { return drv.f; },
      tick, EM, Zs, lad, ptr, man, EMOTES, XF, ALONE, pointer, nextEmote, wake, startDrowsy, fallAsleep, rip, drv, emoteStart, get time() { return time; } };
    return {
      play(s) { if (s === 'alone' && cur === ALONE && !leaving) { lad.again = true; return; } if (SCENES[s]) pending = s; },
      pointer,
    };
  };
})();
